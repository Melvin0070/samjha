import { describe, expect, it } from "vitest";
import { clearMessage, hangupXml, playMessages, readCarrier, streamXml } from "./plivo";
import { signedBase, verifyV3 } from "./signature";
import { mintTicket, readTicket, TICKET_TTL_MS } from "./ticket";

// The fixtures are Plivo's own, from plivo-python tests/resources/test_signature.py.
const NONCE = "12345678901234567890";
const TOKEN = "test-auth-token";
const FORM = { CallUUID: "abc", From: "14155550100" };

describe("carrier signature (R-TEL-6)", () => {
  it("R-TEL-6: accepts Plivo's own signed webhooks, GET and POST, with and without a query", () => {
    const cases = [
      { method: "GET", url: "https://example.com/answer?b=2&a=1", params: {}, signature: "HluExHgAFlS85zbkyPGdu74LyNEfFDqs60mE34TFbdQ=" },
      { method: "POST", url: "https://example.com/answer?b=2&a=1", params: FORM, signature: "ZzLkHpmvSRaYNUSnpb5wXY5X9Y+RD572Fu5BPX8nVsM=" },
      { method: "POST", url: "http://example.com/answer", params: FORM, signature: "Fu/TqrInsE+jdOWvNgZVOs71Yq4gJ/JCzPUoDNA4pF8=" },
    ] as const;
    for (const signed of cases) {
      expect(verifyV3(TOKEN, { ...signed, nonce: NONCE }), signed.url).toBe(true);
    }
  });

  it("R-TEL-6: accepts Plivo's signature on the audio stream's own address", () => {
    const cases = [
      ["wss://example.com/media/stream?tenant=42&env=prod", "Ni6eSQI9zg/LjUt95Nlt5nTYA7FpL6CQuY2F+Yy3jyc="],
      ["wss://example.com/media/stream", "paNuAIW+AAlyCT4lFH8ZrCvzj3gkNuvrX0r877mN3nM="],
      ["ws://example.com/media/stream", "jix7ENJwUDNYvxC3AU548c2sk/+8ZDdTt+sFPs1+jg4="],
    ] as const;
    for (const [url, signature] of cases) {
      expect(verifyV3(TOKEN, { method: "GET", url, params: {}, nonce: NONCE, signature }), url).toBe(true);
    }
  });

  it("R-TEL-6: signs the address as it was written, with a port that was spelled out", () => {
    expect(signedBase("POST", "https://Example.com:443/answer", FORM)).toBe("https://Example.com:443/answer?CallUUIDabcFrom14155550100");
    expect(signedBase("GET", "https://example.com:8443/a%20b?x=1", {})).toBe("https://example.com:8443/a b?x=1");
  });

  it("R-TEL-6: refuses a changed form, another token, a missing header, and takes any of several signatures", () => {
    const signed = { method: "POST", url: "http://example.com/answer", nonce: NONCE, signature: "Fu/TqrInsE+jdOWvNgZVOs71Yq4gJ/JCzPUoDNA4pF8=" } as const;
    expect(verifyV3(TOKEN, { ...signed, params: { ...FORM, CallUUID: "abd" } })).toBe(false);
    expect(verifyV3("another-token", { ...signed, params: FORM })).toBe(false);
    expect(verifyV3(TOKEN, { ...signed, params: FORM, signature: "" })).toBe(false);
    expect(verifyV3("", { ...signed, params: FORM })).toBe(false);
    expect(verifyV3(TOKEN, { ...signed, params: FORM, url: "not a url" })).toBe(false);
    expect(verifyV3(TOKEN, { ...signed, params: FORM, signature: `AAAA, ${signed.signature}` })).toBe(true);
  });
});

describe("stream ticket (R-TEL-6)", () => {
  const SECRET = "sk-test";
  const NOW = 1_000_000;

  it("R-TEL-6: opens a stream only for the call it was signed for, and only for a minute", () => {
    const ticket = mintTicket(SECRET, "call-1", NOW);
    expect(readTicket(SECRET, ticket, NOW + TICKET_TTL_MS)).toBe("call-1");
    expect(readTicket(SECRET, ticket, NOW + TICKET_TTL_MS + 1)).toBeNull();
    expect(readTicket("other-secret", ticket, NOW)).toBeNull();
    expect(readTicket(SECRET, `${ticket}x`, NOW)).toBeNull();
    expect(readTicket(SECRET, "a.b", NOW)).toBeNull();
    const [call, , mac] = ticket.split(".");
    expect(readTicket(SECRET, `${call}.zzzzzzzz.${mac}`, NOW)).toBeNull();
  });
});

describe("carrier wire (R-TEL-8)", () => {
  it("R-TEL-6: the answer is a two-way μ-law stream of her side only, then a redirect back", () => {
    const xml = streamXml("wss://tel.example/tel/stream/t&1", "https://tel.example/tel/answer/hi");
    expect(xml).toContain('bidirectional="true"');
    expect(xml).toContain('keepCallAlive="true"');
    expect(xml).toContain('audioTrack="inbound"');
    expect(xml).toContain('noiseCancellation="true"');
    expect(xml).toContain('contentType="audio/x-mulaw;rate=8000"');
    expect(xml).toContain(">wss://tel.example/tel/stream/t&amp;1</Stream>");
    expect(xml.indexOf("<Redirect")).toBeGreaterThan(xml.indexOf("</Stream>"));
    expect(hangupXml()).toContain("<Hangup/>");
  });

  it("R-TEL-8: a line goes out as raw μ-law in small messages, then one mark", () => {
    const audio = new Uint8Array(20_000).fill(0x7f);
    const messages = playMessages(audio, "s1", "g3").map((m) => JSON.parse(m));
    expect(messages.map((m) => m.event)).toEqual(["playAudio", "playAudio", "playAudio", "checkpoint"]);
    const sent = messages.slice(0, 3).reduce((n, m) => n + Buffer.from(m.media.payload, "base64").length, 0);
    expect(sent).toBe(audio.length);
    expect(messages[0].media).toMatchObject({ contentType: "audio/x-mulaw", sampleRate: 8000 });
    expect(messages[3]).toEqual({ event: "checkpoint", streamId: "s1", name: "g3" });
    expect(JSON.parse(clearMessage("s1"))).toEqual({ event: "clearAudio", streamId: "s1" });
  });

  it("R-TEL-8: reads the carrier's messages and drops what is malformed or not her side", () => {
    const payload = Buffer.from([1, 2, 3]).toString("base64");
    expect(readCarrier(JSON.stringify({ event: "start", start: { callId: "c", streamId: "s" } }))).toEqual({ type: "start", callId: "c", streamId: "s" });
    expect(readCarrier(JSON.stringify({ event: "media", media: { track: "inbound", payload } }))).toEqual({ type: "media", payload: new Uint8Array([1, 2, 3]) });
    expect(readCarrier(JSON.stringify({ event: "media", media: { track: "outbound", payload } }))).toBeNull();
    expect(readCarrier(JSON.stringify({ event: "dtmf", dtmf: { digit: "1" } }))).toEqual({ type: "key", digit: "1" });
    expect(readCarrier(JSON.stringify({ event: "playedStream", name: "g2" }))).toEqual({ type: "played", name: "g2" });
    expect(readCarrier(JSON.stringify({ event: "stop" }))).toEqual({ type: "stop" });
    expect(readCarrier(JSON.stringify({ event: "start", start: {} }))).toBeNull();
    expect(readCarrier("not json")).toBeNull();
    expect(readCarrier("[]")).toBeNull();
  });
});
