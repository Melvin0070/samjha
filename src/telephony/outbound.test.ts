import { describe, expect, it } from "vitest";
import { toLine } from "./audio";
import { callRequest, maskNumber, outboundProblem } from "./outbound";
import { openAiSpeak } from "./speak";

// Made-up numbers in the shape of Indian ones; nobody's phone.
const TO = `+91${"7".repeat(8)}12`;
const FROM = `+9180${"1".repeat(8)}`;
const base = { authId: "MA-test", authToken: "sk-test", from: FROM, to: TO, answerUrl: "https://tel.example/tel/answer/hi", hangupUrl: "https://tel.example/tel/hangup" };

describe("placing a call (R-TEL-20)", () => {
  it("R-TEL-20: only an Indian mobile is rung, only from an Indian number", () => {
    expect(outboundProblem({ from: FROM, to: TO })).toBeNull();
    expect(outboundProblem({ from: FROM, to: "+14155550100" })).toContain("Indian mobile");
    expect(outboundProblem({ from: FROM, to: TO.replace("+", "") })).toContain("Indian mobile");
    expect(outboundProblem({ from: "+14155550100", to: TO })).toContain("ring from");
    expect(() => callRequest({ ...base, to: "+14155550100" })).toThrow("Indian mobile");
  });

  it("R-TEL-20: the number is in the request body only, never in an address, and is masked when written down", () => {
    const request = callRequest(base);
    expect(request.url).toBe("https://api.plivo.com/v1/Account/MA-test/Call/");
    expect(request.url).not.toContain("7777");
    const body = JSON.parse(request.init.body);
    expect(body).toMatchObject({ to: TO.slice(1), from: FROM.slice(1), answer_url: base.answerUrl, hangup_url: base.hangupUrl, answer_method: "POST" });
    expect(body.answer_url).not.toContain("7777");
    expect(body.time_limit).toBeGreaterThan(300);
    expect(maskNumber(TO)).toBe("XXXXXXXXXX12");
    expect(maskNumber(TO)).not.toContain("7");
  });
});

describe("speech for a line with no clip (R-TEL-8)", () => {
  const pcm = new Int16Array(24_000).map((_, i) => Math.round(8000 * Math.sin(i / 8)));
  const body = new Uint8Array(pcm.buffer);

  it("R-TEL-8: server text comes back as 8 kHz μ-law and is made once", async () => {
    let calls = 0;
    const speak = openAiSpeak({
      apiKey: "sk-test",
      model: "m",
      voice: "v",
      fetchImpl: () => {
        calls += 1;
        return Promise.resolve(new Response(body));
      },
    });
    const line = await speak("अड़तीस हज़ार छह सौ", "hi");
    expect(line).toEqual(toLine({ pcm, rate: 24_000 }));
    expect(line?.length).toBe(8000);
    await speak("अड़तीस हज़ार छह सौ", "hi");
    expect(calls).toBe(1);
  });

  it("R-TEL-8: a voice that fails or is too slow gives nothing, so the call uses a recorded line", async () => {
    const failing = openAiSpeak({ apiKey: "sk-test", model: "m", voice: "v", fetchImpl: () => Promise.resolve(new Response("no", { status: 500 })) });
    expect(await failing("कुछ", "hi")).toBeNull();
    const broken = openAiSpeak({ apiKey: "sk-test", model: "m", voice: "v", fetchImpl: () => Promise.reject(new Error("down")) });
    expect(await broken("कुछ", "hi")).toBeNull();
    expect(await failing("क".repeat(601), "hi")).toBeNull();
  });
});
