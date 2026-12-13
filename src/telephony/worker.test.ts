import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { WebSocket } from "ws";
import { listFinishedRecords, verifyFinishedRecord } from "@/app/api/_lib/record";
import { memoryStore, type Store } from "@/app/api/_lib/store";
import { FACT_ORDER } from "@/core/types";
import { FRAME_MS, FRAME_SAMPLES, MULAW_SILENCE } from "./audio";
import type { CallRecord } from "./call";
import { lineClip } from "./clips";
import { NOTICE_LINE } from "./notice";
import type { PlivoRequest } from "./outbound";
import { signatureV3, signedBase } from "./signature";

// A pretend carrier speaks Plivo's wire format to the real worker over a real socket.

const TOKEN = "test-auth-token";
const SECRET = "sk-test";
const NONCE = "n-1";
const CALL = "call-uuid-1";
const SILENT = Buffer.from(new Uint8Array(FRAME_SAMPLES).fill(MULAW_SILENCE)).toString("base64");
const MS_PER_BYTE = FRAME_MS / FRAME_SAMPLES;

let server: Server;
let store: Store;
let base: string;
const logged: Record<string, unknown>[] = [];
const rung: PlivoRequest[] = [];
const APP_KEY = "sk-test-app";
// A made-up number in the shape of an Indian one; nobody's phone.
const DEMO = `+91${"7".repeat(8)}12`;

beforeAll(async () => {
  vi.stubEnv("MOCK", "1");
  vi.resetModules();
  const { createWorker } = await import("./worker");
  store = memoryStore();
  server = createWorker({
    authToken: TOKEN,
    publicUrl: "http://tel.test",
    secret: SECRET,
    store,
    callKey: APP_KEY,
    mediaTimeoutMs: 1_000,
    carrier: { authId: "MA-test", from: `+9180${"1".repeat(8)}` },
    demoPhone: DEMO,
    sendRequest: (request) => {
      rung.push(request);
      return Promise.resolve(true);
    },
    log: (entry) => logged.push(entry),
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = `127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  vi.unstubAllEnvs();
  await new Promise((resolve) => server.close(resolve));
});

function post(path: string, form: Record<string, string>, signed = true): Promise<Response> {
  const signature = signed ? signatureV3(TOKEN, signedBase("POST", `http://tel.test${path}`, form), NONCE) : "";
  return fetch(`http://${base}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", "X-Plivo-Signature-V3": signature, "X-Plivo-Signature-V3-Nonce": NONCE },
    body: new URLSearchParams(form).toString(),
  });
}

const STREAM_URL = /<Stream[^>]*>ws:\/\/tel\.test(\/tel\/stream\/[^<]+)<\/Stream>/;

interface Heard {
  marks: string[];
  playedMs: number;
  closed: boolean;
}

/** Plays what the worker sends at the speed of the caller's own audio, sends silence back, and acknowledges each mark. */
function silentCaller(path: string, callId: string): Promise<Heard> {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(`ws://${base}${path}`);
    const heard: Heard = { marks: [], playedMs: 0, closed: false };
    let owedMs = 0;
    let pump: NodeJS.Timeout | null = null;
    const frame = JSON.stringify({ event: "media", media: { track: "inbound", payload: SILENT } });
    socket.on("open", () => {
      socket.send(JSON.stringify({ event: "start", start: { callId, streamId: "stream-1" } }));
      // Far faster than a real line: the call's clock is the audio it is sent, not the wall.
      pump = setInterval(() => {
        for (let sent = 0; sent < 100 && socket.readyState === WebSocket.OPEN; sent += 1) {
          socket.send(frame);
          if (owedMs > 0) {
            owedMs -= FRAME_MS;
            if (owedMs <= 0 && pendingMark) {
              socket.send(JSON.stringify({ event: "playedStream", streamId: "stream-1", name: pendingMark }));
              pendingMark = null;
            }
          }
        }
      }, 1);
    });
    let pendingMark: string | null = null;
    socket.on("message", (data) => {
      const message = JSON.parse(data.toString());
      if (message.event === "playAudio") {
        const ms = Buffer.from(message.media.payload, "base64").length * MS_PER_BYTE;
        owedMs += ms;
        heard.playedMs += ms;
      } else if (message.event === "checkpoint") {
        heard.marks.push(message.name);
        pendingMark = message.name;
      }
    });
    socket.on("close", () => {
      if (pump) {
        clearInterval(pump);
      }
      heard.closed = true;
      resolve(heard);
    });
    socket.on("error", reject);
  });
}

function refusedUpgrade(path: string): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = new WebSocket(`ws://${base}${path}`);
    socket.on("open", () => {
      socket.close();
      resolve(false);
    });
    socket.on("error", () => resolve(true));
  });
}

async function record(callId: string): Promise<CallRecord | null> {
  const raw = await store.get(`call:${callId}`);
  return raw ? (JSON.parse(raw) as CallRecord) : null;
}

describe("the media worker over a real socket", () => {
  it("R-TEL-6: a webhook the carrier did not sign is refused and nothing is spoken", async () => {
    const unsigned = await post("/tel/answer/hi", { CallUUID: CALL }, false);
    expect(unsigned.status).toBe(403);
    expect(await unsigned.text()).not.toContain("<Stream");
    expect((await post("/tel/answer/xx", { CallUUID: CALL })).status).toBe(404);
  });

  it("R-TEL-6: a stream opens only with a ticket signed for that call, and only once", async () => {
    expect(await refusedUpgrade("/tel/stream/hi/not.a.ticket")).toBe(true);
    const answer = await post("/tel/answer/hi", { CallUUID: "call-other" });
    const path = STREAM_URL.exec(await answer.text())?.[1] ?? "";
    // The right ticket, but the stream says it is another call.
    const wrongCall = await silentCaller(path, "call-someone-else");
    expect(wrongCall.marks).toEqual([]);
    expect(await refusedUpgrade(path)).toBe(true);
  });

  it("R-TEL-11, R-TEL-17, R-REC-3: a signed call hears the first line; three silences end it with the person line and a sealed record", async () => {
    const answer = await post("/tel/answer/hi", { CallUUID: CALL, From: "0000000000", Direction: "outbound" });
    expect(answer.status).toBe(200);
    const xml = await answer.text();
    const path = STREAM_URL.exec(xml)?.[1] ?? "";
    expect(path).toContain("/tel/stream/hi/");
    const heard = await silentCaller(path, CALL);
    // The first line, two requests to speak up, then the closing line.
    expect(heard.marks).toEqual(["g1", "g2", "g3", "g4"]);
    expect(heard.playedMs).toBeGreaterThan(20_000);
    expect(heard.closed).toBe(true);
    expect(await record(CALL)).toMatchObject({ outcome: "not_finished", endReason: "silence", streams: 1 });
    const saved = await listFinishedRecords(store);
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({ outcome: "not_finished", channel: "phone", seeded: false });
    expect(verifyFinishedRecord(saved[0]).valid).toBe(true);
    // The redirect after the stream finds the check over and ends the call without a word.
    const after = await post("/tel/answer/hi", { CallUUID: CALL });
    expect(await after.text()).toContain("<Hangup/>");
    expect(JSON.stringify(logged)).not.toContain("0000000000");
  }, 20_000);

  it("R-TEL-15, R-TEL-19: only the app may ask for a call or read one; an answered call is tied to its request and seen without a number", async () => {
    const asked = { sessionId: "session-w1", lang: "hi", ledgerHead: "ab".repeat(32) };
    const ask = (key: string) =>
      fetch(`http://${base}/tel/call`, { method: "POST", headers: { authorization: `Bearer ${key}`, "content-type": "application/json" }, body: JSON.stringify(asked) });
    expect((await ask("wrong-key")).status).toBe(404);
    expect(rung).toHaveLength(0);
    const placed = await ask(APP_KEY);
    expect(placed.status).toBe(200);
    const { ref } = (await placed.json()) as { ref: string };
    expect(JSON.parse(rung[0].init.body)).toMatchObject({ answer_url: `http://tel.test/tel/answer/hi/${ref}` });
    const see = (key: string) => fetch(`http://${base}/tel/call/${ref}`, { headers: { authorization: `Bearer ${key}` } });
    expect((await see("wrong-key")).status).toBe(404);
    expect(await (await see(APP_KEY)).json()).toMatchObject({ state: "ringing" });
    const answer = await post(`/tel/answer/hi/${ref}`, { CallUUID: "call-app-1" });
    // The Redirect comes back to the same address, so a picked-up call keeps its tie.
    expect(await answer.text()).toContain(`http://tel.test/tel/answer/hi/${ref}`);
    await post("/tel/hangup", { CallUUID: "call-app-1" });
    const seen = await (await see(APP_KEY)).text();
    expect(seen).not.toContain(DEMO.replace("+", ""));
    expect(JSON.stringify(logged)).not.toContain(DEMO.replace("+", ""));
  });

  it("R-TEL-22, R-TEL-23: a call asked for as a signing check runs that check; only a known check and a known call are taken", async () => {
    const send = (body: Record<string, unknown>) =>
      fetch(`http://${base}/tel/call`, {
        method: "POST",
        headers: { authorization: `Bearer ${APP_KEY}`, "content-type": "application/json" },
        body: JSON.stringify({ sessionId: "session-w2", lang: "hi", ledgerHead: "ab".repeat(32), ...body }),
      });
    expect((await send({ flow: "anything" })).status).toBe(400);
    expect((await send({ revise: "ref-that-never-was" })).status).toBe(404);
    const before = rung.length;
    const { ref } = (await (await send({ flow: "signing" })).json()) as { ref: string };
    expect(rung).toHaveLength(before + 1);
    const answer = await post(`/tel/answer/hi/${ref}`, { CallUUID: "call-sign-1" });
    await silentCaller(STREAM_URL.exec(await answer.text())?.[1] ?? "", "call-sign-1");
    expect((await record("call-sign-1"))?.session.signing).toMatchObject({ phase: "terms", insurance: "pending" });
    // She never refused the insurance, so there is nothing for the branch to take off.
    expect((await send({ revise: ref })).status).toBe(409);
  }, 20_000);

  it("R-TEL-23: when an outbound request link is lost, the worker ends silently", async () => {
    const ask = { version: 1, ref: "ref-revised-lost", revises: "ref-earlier", flow: "signing" };
    const callId = "call-revised-lost";
    const answerPath = `/tel/answer/hi/${ask.ref}`;
    await store.set(`call:ask:${ask.ref}`, JSON.stringify(ask));
    const prior = { version: 1, ref: "ref-placed-before-restart", flow: "signing" };
    const priorPath = `/tel/answer/hi/${prior.ref}`;
    await store.set(`call:ask:${prior.ref}`, JSON.stringify(prior));
    const ticket = STREAM_URL.exec(await (await post(priorPath, { CallUUID: "call-before-restart" })).text())?.[1] ?? "";
    expect(ticket).toContain("/tel/stream/hi/");
    await store.del(`call:ask:${prior.ref}`);
    expect(await refusedUpgrade(ticket)).toBe(true);

    const noOpening = await post(answerPath, { CallUUID: callId });
    expect(await noOpening.text()).toBe('<?xml version="1.0" encoding="UTF-8"?><Response><Hangup/></Response>');
    await store.del(`call:ask:${ask.ref}`);
    const afterRestart = await post(answerPath, { CallUUID: callId });
    expect(await afterRestart.text()).toBe('<?xml version="1.0" encoding="UTF-8"?><Response><Hangup/></Response>');
    expect(await record(callId)).toBeNull();
  });

  it("R-TEL-26: a stalled stream closes and the redirect cannot restart the check", async () => {
    const answer = "/tel/answer/hi";
    const callId = "call-media-stalled";
    const form = { CallUUID: callId, Direction: "outbound" };
    const path = STREAM_URL.exec(await (await post(answer, form)).text())?.[1] ?? "";
    expect(path).toContain("/tel/stream/hi/");
    const socket = new WebSocket(`ws://${base}${path}`);
    await new Promise<void>((resolve, reject) => {
      socket.on("error", reject);
      socket.on("open", () => socket.send(JSON.stringify({ event: "start", start: { callId, streamId: "stalled" } })));
      socket.on("close", () => resolve());
    });
    expect(await record(callId)).toMatchObject({ outcome: "not_finished", endReason: "media_timeout" });
    expect(await (await post(answer, form)).text()).toContain("<Hangup/>");
  });

  it("R-TEL-21: when two streams in a row never open, the carrier is told to play the person line and end the call, and the request is kept", async () => {
    const first = await post("/tel/answer/mai", { CallUUID: "call-no-stream" });
    const second = await post("/tel/answer/mai", { CallUUID: "call-no-stream" });
    expect(await first.text()).toContain("<Stream");
    expect(await second.text()).toContain("<Stream");
    const third = await post("/tel/answer/mai", { CallUUID: "call-no-stream" });
    expect(await third.text()).toBe('<?xml version="1.0" encoding="UTF-8"?><Response><Play>http://tel.test/tel/clip/mai/person.wav</Play><Hangup/></Response>');
    const { savedCallback } = await import("./reattach");
    expect(await savedCallback(store, "call-no-stream")).toMatchObject({ callId: "call-no-stream", lang: "mai" });
    const clip = await fetch(`http://${base}/tel/clip/mai/person.wav`);
    expect(clip.headers.get("content-type")).toBe("audio/wav");
    expect(Buffer.from(await clip.arrayBuffer()).subarray(0, 4).toString()).toBe("RIFF");
    expect((await fetch(`http://${base}/tel/clip/mai/greeting.wav`)).status).toBe(404);
  });

  it("R-TEL-21: a stream that opened clears the count, so a call that drops and comes back is offered a stream again", async () => {
    const answer = await post("/tel/answer/hi", { CallUUID: "call-drops" });
    const path = STREAM_URL.exec(await answer.text())?.[1] ?? "";
    await new Promise<void>((resolve, reject) => {
      const socket = new WebSocket(`ws://${base}${path}`);
      socket.on("open", () => {
        socket.send(JSON.stringify({ event: "start", start: { callId: "call-drops", streamId: "stream-d" } }));
        setTimeout(() => socket.close(), 100);
      });
      socket.on("close", () => resolve());
      socket.on("error", reject);
    });
    for (let again = 0; again < 2; again += 1) {
      expect(await (await post("/tel/answer/hi", { CallUUID: "call-drops" })).text()).toContain("<Stream");
    }
  });

  it("R-TEL-17, R-REC-3: repeated hang-up saves a dropped stream once", async () => {
    const count = (await listFinishedRecords(store)).length;
    const answer = await post("/tel/answer/hi", { CallUUID: "call-3", Direction: "outbound" });
    const path = STREAM_URL.exec(await answer.text())?.[1] ?? "";
    await new Promise<void>((resolve, reject) => {
      const socket = new WebSocket(`ws://${base}${path}`);
      socket.on("open", () => socket.send(JSON.stringify({ event: "start", start: { callId: "call-3", streamId: "s" } })));
      socket.on("message", (data) => {
        if (JSON.parse(data.toString()).event === "checkpoint") {
          socket.close();
        }
      });
      socket.on("close", () => resolve());
      socket.on("error", reject);
    });
    expect(await record("call-3")).toMatchObject({ outcome: "active", endReason: null });
    expect((await post("/tel/hangup", { CallUUID: "call-3" })).status).toBe(200);
    expect(await record("call-3")).toMatchObject({ outcome: "not_finished", endReason: "hung_up" });
    expect((await post("/tel/hangup", { CallUUID: "call-3" })).status).toBe(200);
    const saved = await listFinishedRecords(store);
    expect(saved).toHaveLength(count + 1);
    expect(saved[0]).toMatchObject({ outcome: "not_finished", channel: "phone" });
  });

  it("R-TEL-17: signed hang-up ends the live check before slow admission cleanup", async () => {
    const callId = "call-hangup-first";
    await post("/tel/hangup", { CallUUID: "call-drops" });
    const answer = await post("/tel/answer/hi", { CallUUID: callId, Direction: "outbound" });
    const path = STREAM_URL.exec(await answer.text())?.[1] ?? "";
    expect(path).toContain("/tel/stream/hi/");
    const socket = new WebSocket(`ws://${base}${path}`);
    const ready = new Promise<void>((resolve, reject) => {
      socket.on("error", reject);
      socket.on("open", () => socket.send(JSON.stringify({ event: "start", start: { callId, streamId: "hangup" } })));
      socket.on("message", (data) => {
        if (JSON.parse(data.toString()).event === "checkpoint") resolve();
      });
    });
    try {
      await ready;
      const get = store.get.bind(store);
      const history = "call:lim:inbound";
      const delayed = Promise.withResolvers<string | null>();
      const read = vi.spyOn(store, "get").mockImplementation((key) => key === history ? delayed.promise : get(key));
      const hungUp = post("/tel/hangup", { CallUUID: callId });
      try {
        await vi.waitFor(async () => {
          expect(await record(callId)).toMatchObject({ outcome: "not_finished", endReason: "hung_up" });
        }, { timeout: 300 });
      } finally {
        read.mockRestore();
        delayed.resolve(await get(history));
        await hungUp;
      }
    } finally {
      socket.close();
    }
  });

  it("R-TEL-18: with no carrier key the worker says so and refuses every webhook", async () => {
    const { createWorker } = await import("./worker");
    const keyless = createWorker({ authToken: "", publicUrl: "http://tel.test", secret: SECRET, store: memoryStore() });
    await new Promise<void>((resolve) => keyless.listen(0, "127.0.0.1", resolve));
    const at = `http://127.0.0.1:${(keyless.address() as AddressInfo).port}`;
    expect(await (await fetch(`${at}/healthz`)).json()).toMatchObject({ ok: true, carrier: "key not set" });
    const refused = await fetch(`${at}/tel/answer/hi`, { method: "POST", body: "CallUUID=x" });
    expect(refused.status).toBe(403);
    await new Promise((resolve) => keyless.close(resolve));
  });

  it("R-TEL-29, R-TEL-30: signed inbound callers hear recordings only, can recap, and can request one callback", async () => {
    const callId = "022cae56-e888-4296-89d9-19b55cb3b2e0";
    const form = { CallUUID: callId, From: DEMO, Direction: "inbound" };
    const answerPath = "/tel/answer/mai";
    const logStart = logged.length;
    const finishedBefore = await listFinishedRecords(store);
    const answered = await post(answerPath, form);
    const path = STREAM_URL.exec(await answered.text())?.[1] ?? "";
    expect(path).toContain("/tel/stream/mai/");
    const played: Buffer[][] = [[]];
    await new Promise<void>((resolve, reject) => {
      const socket = new WebSocket(`ws://${base}${path}`);
      socket.on("error", reject);
      socket.on("close", () => resolve());
      socket.on("open", () => socket.send(JSON.stringify({ event: "start", start: { callId, streamId: "incoming" } })));
      socket.on("message", (data) => {
        const message = JSON.parse(data.toString());
        if (message.event === "playAudio") played.at(-1)?.push(Buffer.from(message.media.payload, "base64"));
        if (message.event !== "checkpoint") return;
        const key = ["1", "2", "0"][played.length - 1];
        socket.send(JSON.stringify({ event: "playedStream", streamId: "incoming", name: message.name }));
        if (key === undefined) return;
        played.push([]);
        const sendKey = () => socket.send(JSON.stringify({ event: "dtmf", dtmf: { digit: key, track: "inbound" } }));
        sendKey();
        if (key === "0") sendKey();
      });
    });
    const everyTerm = FACT_ORDER.map((id) => `explain.${id}`);
    const recap = ["explain.cash_in_hand", "explain.instalment", "explain.total"];
    const expected = [[NOTICE_LINE, ...everyTerm], everyTerm, recap, ["branch_review"]];
    expect(played).toHaveLength(expected.length);
    for (const [index, lines] of expected.entries()) {
      const clips = lines.map((id) => Buffer.from(lineClip("mai", id) ?? []));
      expect(clips.every((clip) => clip.length > 0)).toBe(true);
      expect(Buffer.concat(played[index]).equals(Buffer.concat(clips))).toBe(true);
    }
    expect(logged.slice(logStart)).not.toContainEqual(expect.objectContaining({ type: "heard" }));
    expect(await record(callId)).toBeNull();
    expect(await listFinishedRecords(store)).toEqual(finishedBefore);
    expect(await (await post(answerPath, form)).text()).toContain("<Hangup/>");

    const queue = (key: string) => fetch(`http://${base}/tel/callbacks`, { headers: { authorization: `Bearer ${key}` } });
    expect((await queue("wrong-key")).status).toBe(404);
    const listed = await queue(APP_KEY);
    expect(listed.status).toBe(200);
    const body = await listed.json();
    expect(body).toEqual({ callbacks: [{ ref: callId, lang: "mai", askedAt: expect.any(String) }] });
    expect(JSON.stringify(body)).not.toContain(DEMO);
  });
});
