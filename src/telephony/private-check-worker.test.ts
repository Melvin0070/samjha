import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { WebSocket } from "ws";
import { POST } from "@/app/api/cases/followup/route";
import { saveFinishedRecord } from "@/app/api/_lib/record";
import { readPrivateCheck } from "@/app/api/_lib/record-private-check";
import { claimRelease } from "@/app/api/_lib/record-release-proof";
import { getStore, resetStoreForTests } from "@/app/api/_lib/store";
import { resetRateLimitsForTests } from "@/app/api/_lib/rate-limit";
import { SEED_LOAN } from "@/core/loan";
import { needText, SEED_HOUSEHOLD } from "@/core/need";
import { createSession } from "@/core/session";
import { resetConfigForTests } from "@/lib/config";
import type { AsrProvider } from "@/providers/types";
import { FRAME_SAMPLES, mulawEncode, MULAW_SILENCE } from "./audio";
import type { PlivoRequest } from "./outbound";
import { signatureV3, signedBase } from "./signature";
import { createWorker } from "./worker";

// The whole private call: the officer asks in the app, a pretend carrier rings, signs and streams to the real worker.

const TOKEN = "sk-test-carrier";
const NONCE = "n-private";
const OFFICER = "sk-test-officer";
const WORKER_KEY = "sk-test-worker";
const WORKER_URL = "https://worker.test";
const DEMO = `+91${"7".repeat(8)}12`;
const NOW = "2026-12-13T12:00:00.000Z";
const SILENT = Buffer.from(new Uint8Array(FRAME_SAMPLES).fill(MULAW_SILENCE)).toString("base64");
const WAVE = Buffer.from(mulawEncode(Int16Array.from({ length: FRAME_SAMPLES }, (__, i) => i % 2 ? -6000 : 6000))).toString("base64");
const QUIET_FRAMES = 15;
const VOICE_FRAMES = 15;
const TAIL_FRAMES = 25;

let server: Server;
let base: string;
let spoken: string[];
let rung: PlivoRequest[];

function recogniser(name: AsrProvider["name"], answers: readonly string[]): AsrProvider {
  let heard = 0;
  return {
    name,
    transcribe: async () => ({ text: answers[heard++] ?? "", textEn: "", provider: name, durationSec: null }),
  };
}

async function start(answers: readonly string[]) {
  server = createWorker({
    authToken: TOKEN, publicUrl: WORKER_URL, secret: "sk-test-session", store: getStore(), callKey: WORKER_KEY,
    carrier: { authId: "MA-test", from: `+9180${"1".repeat(8)}` }, demoPhone: DEMO, nowMs: () => Date.parse(NOW),
    sendRequest: async (request) => {
      rung.push(request);
      return true;
    },
    speak: async (text: string) => {
      spoken.push(text);
      return Uint8Array.of(MULAW_SILENCE);
    },
    privateAsr: [recogniser("openai", answers), recogniser("sarvam", answers)],
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = `127.0.0.1:${(server.address() as AddressInfo).port}`;
  vi.stubGlobal("fetch", (url: string, init: RequestInit) => realFetch(url.replace(WORKER_URL, `http://${base}`), init));
}

const realFetch = globalThis.fetch;

beforeEach(() => {
  spoken = [];
  rung = [];
  vi.stubEnv("STAGE_APP_URL", "https://app.test");
  vi.stubEnv("VERCEL", undefined);
  vi.stubEnv("SESSION_SECRET", "sk-test-session");
  vi.stubEnv("TEL_OFFICER_CODE", OFFICER);
  vi.stubEnv("TEL_WORKER_URL", WORKER_URL);
  vi.stubEnv("TEL_WORKER_KEY", WORKER_KEY);
  resetRateLimitsForTests();
  resetStoreForTests();
  resetConfigForTests();
});

afterEach(async () => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  resetConfigForTests();
  if (server.listening) await new Promise((resolve) => server.close(resolve));
});

async function releasedRecord() {
  const { state } = createSession(SEED_LOAN, "hi", "private-call", NOW, "signing");
  const passed = { ...state, status: "passed" as const, facts: state.facts.map((fact) => ({ ...fact, status: "passed" as const })) };
  const record = await saveFinishedRecord(passed, { channel: "app" }, getStore());
  if (!record) throw new Error("Expected a sealed record");
  await claimRelease(getStore(), passed);
  return record;
}

function officer(recordId: string, action: string) {
  return POST(new Request("http://localhost/api/cases/followup", {
    method: "POST", headers: { authorization: `Bearer ${OFFICER}`, "content-type": "application/json" },
    body: JSON.stringify({ recordId, action }),
  }));
}

function carrierPost(path: string, form: Record<string, string>): Promise<Response> {
  const signature = signatureV3(TOKEN, signedBase("POST", `${WORKER_URL}${path}`, form), NONCE);
  return realFetch(`http://${base}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", "X-Plivo-Signature-V3": signature, "X-Plivo-Signature-V3-Nonce": NONCE },
    body: new URLSearchParams(form).toString(),
  });
}

/** Acknowledges each line once it is played, then answers once in a short burst of voice. */
function caller(path: string, callId: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const signature = signatureV3(TOKEN, signedBase("GET", `wss://worker.test${path}`, {}), NONCE);
    const socket = new WebSocket(`ws://${base}${path}`, {
      headers: { "X-Plivo-Signature-V3": signature, "X-Plivo-Signature-V3-Nonce": NONCE },
    });
    const frame = (payload: string) => JSON.stringify({ event: "media", media: { track: "inbound", payload } });
    socket.on("open", () => socket.send(JSON.stringify({ event: "start", start: { callId, streamId: "stream-p" } })));
    socket.on("message", (data) => {
      const message = JSON.parse(data.toString());
      if (message.event !== "checkpoint") return;
      socket.send(JSON.stringify({ event: "playedStream", streamId: "stream-p", name: message.name }));
      for (let i = 0; i < QUIET_FRAMES; i++) socket.send(frame(SILENT));
      for (let i = 0; i < VOICE_FRAMES; i++) socket.send(frame(WAVE));
      for (let i = 0; i < TAIL_FRAMES; i++) socket.send(frame(SILENT));
    });
    socket.on("close", () => resolve());
    socket.on("error", reject);
  });
}

async function ringAndAnswer(recordId: string, callId: string, to = DEMO) {
  expect((await officer(recordId, "private-start")).status).toBe(200);
  expect(rung).toHaveLength(1);
  const answerUrl: string = JSON.parse(rung[0].init.body).answer_url;
  const path = answerUrl.replace(WORKER_URL, "");
  const xml = await (await carrierPost(path, { CallUUID: callId, Direction: "outbound", To: to })).text();
  return /<Stream[^>]*>wss:\/\/worker\.test(\/tel\/stream\/[^<]+)<\/Stream>/u.exec(xml)?.[1] ?? null;
}

it("R-TEL-34: an officer request rings the test phone, privacy is confirmed before the household figure, and a wrong figure seals a referral", async () => {
  await start(["हाँ", "हाँ", "हाँ", "1600 रुपये"]);
  const record = await releasedRecord();
  const stream = await ringAndAnswer(record.id, "call-private-1");
  expect(stream).not.toBeNull();
  await caller(stream ?? "", "call-private-1");

  const household = needText("hi", SEED_LOAN, "householdTotal", null, SEED_HOUSEHOLD);
  const figure = spoken.indexOf(household);
  expect(figure).toBeGreaterThan(0);
  expect(spoken[0]).toContain("स्पीकर");
  expect(spoken.slice(0, figure).some((text) => text.includes("1520"))).toBe(false);

  const entry = await readPrivateCheck(getStore(), record);
  expect(entry).toMatchObject({ result: "referred", step: "household_total", desk: "non_sales", at: NOW });
  expect(JSON.stringify(entry)).not.toContain("1600");
  // One request per record: the officer cannot ring her again.
  expect((await officer(record.id, "private-start")).status).toBe(409);
}, 20_000);

it("R-TEL-34: a no to privacy refers her before any household figure is spoken", async () => {
  await start(["नहीं"]);
  const record = await releasedRecord();
  await caller(await ringAndAnswer(record.id, "call-private-2") ?? "", "call-private-2");
  expect(spoken).not.toContain(needText("hi", SEED_LOAN, "householdTotal", null, SEED_HOUSEHOLD));
  expect(await readPrivateCheck(getStore(), record)).toMatchObject({ result: "referred", step: "privacy", desk: "non_sales" });
}, 20_000);

it("R-TEL-34: a private answer from any phone but the test phone opens no stream", async () => {
  await start([]);
  const record = await releasedRecord();
  expect(await ringAndAnswer(record.id, "call-private-3", `+91${"6".repeat(8)}12`)).toBeNull();
  expect(spoken).toEqual([]);
  expect(await readPrivateCheck(getStore(), record)).toBeNull();
});
