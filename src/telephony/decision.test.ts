import type { AddressInfo } from "node:net";
import { WebSocket } from "ws";
import { expect, it, vi } from "vitest";
import { listFinishedRecords } from "@/app/api/_lib/record";
import { memoryStore } from "@/app/api/_lib/store";
import { forbiddenSpeech } from "@/core/forbidden-speech";
import { LANGS } from "@/core/types";
import { lineClip } from "./clips";
import { decisionCalls, noticeLine, prepareNotice } from "./decision";
import { listOfficerCallbacks } from "./officer-callbacks";
import { NOTICE_LINE } from "./notice";
import type { PlivoRequest } from "./outbound";
import { signatureV3, signedBase } from "./signature";
import { createWorker } from "./worker";

const PHONE = "+91" + "7".repeat(8) + "12";
const URL_BASE = "https://worker.test";
const AUTH = "sk-test-carrier";
const KEY = "sk-test-worker";
const ASK = { notificationId: "b".repeat(64), sessionId: "test-session", lang: "mai", ledgerHead: "a".repeat(64), decision: "upheld" };

it("R-HELP-23: approved decision lines pass the speech guard in every language; an unavailable voice fails before placement", async () => {
  for (const lang of LANGS) {
    for (const decision of ["upheld", "not_upheld"] as const) {
      const line = noticeLine(lang, decision);
      expect(line).toContain("डेमो");
      expect(forbiddenSpeech(line)).toBeNull();
      expect(await prepareNotice(lang, decision, async () => null)).toBeNull();
    }
  }
});

it.each([
  { event: "playedStream", callbackFails: false },
  { event: "stop", callbackFails: false },
  { event: "dtmf", callbackFails: false },
  { event: "dtmf", callbackFails: true },
])("R-HELP-23, R-TEL-30: decision playback ends at $event (callback failure: $callbackFails)", async ({ event, callbackFails }) => {
  const store = memoryStore();
  const append = vi.spyOn(store, "append");
  if (callbackFails) append.mockRejectedValue(new Error("store unavailable"));
  const sent: PlivoRequest[] = [];
  const sound = new Uint8Array([1, 2, 3]);
  const speak = vi.fn(async () => sound);
  const worker = createWorker({
    authToken: AUTH, publicUrl: URL_BASE, secret: "sk-test", callKey: KEY, store, speak,
    carrier: { authId: "MA-test", from: "+9180" + "1".repeat(8) }, demoPhone: PHONE,
    sendRequest: async (request) => { sent.push(request); return true; },
    log: () => {},
  });
  await new Promise<void>((resolve) => worker.listen(0, "127.0.0.1", resolve));
  const base = "127.0.0.1:" + (worker.address() as AddressInfo).port;
  const ask = (body: unknown, key = KEY) => fetch("http://" + base + "/tel/decision", {
    method: "POST", headers: { authorization: "Bearer " + key }, body: JSON.stringify(body),
  });
  try {
    expect((await ask(ASK, "wrong")).ok).toBe(false);
    expect((await ask({ ...ASK, to: "arbitrary" })).status).toBe(400);
    expect((await ask({ ...ASK, decision: "pay me" })).status).toBe(400);
    expect((await ask({ ...ASK, notificationId: "invalid" })).status).toBe(400);
    expect(speak).not.toHaveBeenCalled();
    expect(sent).toHaveLength(0);
    const response = await ask(ASK);
    expect(response.status).toBe(200);
    const { ref } = await response.json();
    expect(sent).toHaveLength(1);
    expect(JSON.parse(sent[0].init.body).to).toBe(PHONE.slice(1));
    expect(speak).toHaveBeenCalledWith(noticeLine("mai", "upheld"), "mai");
    const path = "/tel/answer/mai/" + ref;
    const form = { CallUUID: crypto.randomUUID() };
    const nonce = "test";
    const signature = signatureV3(AUTH, signedBase("POST", URL_BASE + path, form), nonce);
    const answer = () => fetch("http://" + base + path, {
      method: "POST", headers: { "X-Plivo-Signature-V3": signature, "X-Plivo-Signature-V3-Nonce": nonce },
      body: new URLSearchParams(form),
    });
    const xml = await (await answer()).text();
    const match = /<Stream[^>]*>wss:\/\/worker\.test(\/tel\/stream\/[^<]+)<\/Stream>/.exec(xml);
    if (!match) throw new Error("Missing signed stream");
    const parts: Buffer[] = [];
    await new Promise<void>((resolve, reject) => {
      const socket = new WebSocket("ws://" + base + match[1]);
      socket.on("open", () => socket.send(JSON.stringify({ event: "start", start: { callId: form.CallUUID, streamId: "one" } })));
      socket.on("message", (data) => {
        const message = JSON.parse(data.toString());
        if (message.event === "playAudio") parts.push(Buffer.from(message.media.payload, "base64"));
        if (message.event === "checkpoint") {
          if (message.name === "decision") {
            socket.send(JSON.stringify({ event, streamId: "one", name: message.name, dtmf: { digit: "0" } }));
            if (callbackFails) socket.send(JSON.stringify({ event: "playedStream", streamId: "one", name: message.name }));
          } else {
            socket.send(JSON.stringify({ event: "playedStream", streamId: "one", name: message.name }));
          }
        }
      });
      socket.on("close", () => resolve());
      socket.on("error", reject);
    });
    const expectedAudio = [lineClip("mai", NOTICE_LINE)!, sound];
    if (callbackFails) {
      expect(append).toHaveBeenCalledTimes(2);
      expectedAudio.push(lineClip("mai", "callback_unavailable")!);
    }
    expect(Buffer.concat(parts)).toEqual(Buffer.concat(expectedAudio));
    expect(await (await answer()).text()).toContain("<Hangup/>");
    expect(await listFinishedRecords(store)).toEqual([]);
    const callbacks = await listOfficerCallbacks(store);
    expect(callbacks.map((item) => item.ref)).toEqual(event === "dtmf" && !callbackFails ? [form.CallUUID] : []);
  } finally {
    await new Promise((resolve) => worker.close(resolve));
  }
});

function placement() {
  const send = vi.fn<() => Promise<boolean>>().mockResolvedValue(true);
  const deps = {
    store: memoryStore(), nowMs: Date.now, newRef: () => crypto.randomUUID(), publicUrl: URL_BASE,
    carrier: { authId: "MA-test", authToken: AUTH, from: "+9180" + "1".repeat(8) }, demoPhone: PHONE, send,
  };
  const speak = vi.fn(async () => new Uint8Array([1]));
  const place = () => decisionCalls(speak).place(deps, "mai", ASK);
  return { place, send, speak };
}

it("R-HELP-23: simultaneous worker requests and retries after success dial only once", async () => {
  const { place, send, speak } = placement();
  const results = await Promise.all([place(), place()]);
  expect(results.filter((result) => result.ok)).toHaveLength(1);
  expect(await place()).toMatchObject({ ok: false, status: 409 });
  expect(speak).toHaveBeenCalledOnce();
  expect(send).toHaveBeenCalledOnce();
});

it("R-HELP-23: a definite refusal permits another attempt but ambiguous delivery blocks replay", async () => {
  const { place, send } = placement();
  send.mockResolvedValueOnce(false).mockRejectedValueOnce(new Error("unknown carrier response"));
  expect(await place()).toMatchObject({ ok: false, error: "the carrier did not take the call" });
  expect(await place()).toMatchObject({ ok: false, error: "the carrier did not confirm the call" });
  expect(await place()).toMatchObject({ ok: false, status: 409 });
  expect(send).toHaveBeenCalledTimes(2);
});
