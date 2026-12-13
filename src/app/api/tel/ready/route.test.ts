import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as storage from "@/app/api/_lib/store";
import { getStore, memoryStore, resetStoreForTests } from "@/app/api/_lib/store";
import { resetConfigForTests } from "@/lib/config";
import { callsRemaining, MAX_CALLS_PER_DAY, placeCall } from "@/telephony/place";
import { createWorker, type WorkerConfig } from "@/telephony/worker";
import { checkStage } from "../../../../../scripts/stage-ready.mjs";
import { GET } from "./route";

const appUrl = "https://app.example";
const workerUrl = "https://worker.example";
const key = "sk-test-app";
const secret = "sk-test-session";
const phone = `+91${"7".repeat(8)}12`;
const now = Date.parse("2026-12-13T10:00:00Z");
const send = vi.fn();
const localFetch = globalThis.fetch;
let server: Server;
let worker: WorkerConfig;
let base: string;

beforeEach(() => {
  vi.stubEnv("STAGE_APP_URL", appUrl);
  vi.stubEnv("TEL_WORKER_URL", workerUrl);
  vi.stubEnv("TEL_WORKER_KEY", key);
  vi.stubEnv("SESSION_SECRET", secret);
  vi.stubEnv("OPENAI_API_KEY", "sk-test-speech");
  vi.stubEnv("SARVAM_API_KEY", "sk-test-sarvam");
  vi.stubEnv("MOCK", "0");
  for (const name of ["KV_REST_API_URL", "KV_REST_API_TOKEN", "UPSTASH_REDIS_REST_URL", "UPSTASH_REDIS_REST_TOKEN"]) {
    vi.stubEnv(name, undefined);
  }
  resetConfigForTests();
  worker = {
    publicUrl: workerUrl, authToken: "sk-test-carrier", secret, callKey: key,
    store: memoryStore(), nowMs: () => now, demoPhone: phone,
    carrier: { authId: "MA-test", from: phone }, sendRequest: send,
  };
  server = createWorker(worker);
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    expect(init.redirect).toBe("error");
    expect(init.body).toBeUndefined();
    expect(JSON.stringify([url, init.headers])).not.toContain("sk-test");
    if (url === `${appUrl}/api/tel/ready`) return GET(new Request(url, init));
    if (url === `${workerUrl}/tel/ready`) return localFetch(`${base}/tel/ready`, init);
    throw new Error("Unexpected network request");
  });
});

async function fillAllowance(count: number) {
  for (let n = 0; n < count; n += 1) {
    const placed = await placeCall({
      store: worker.store, nowMs: () => now, newRef: () => `test-ref-${n}`, publicUrl: workerUrl,
      carrier: { authId: "MA-test", authToken: "sk-test", from: phone },
      demoPhone: phone, send: async () => true,
    }, { sessionId: `test-session-${n}`, lang: "hi", ledgerHead: "ab".repeat(32) });
    expect(placed.ok).toBe(true);
  }
}

async function start() {
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  resetConfigForTests();
  resetStoreForTests();
  if (server.listening) await new Promise((resolve) => server.close(resolve));
  expect(send).not.toHaveBeenCalled();
});

const check = () => checkStage({ appUrl, workerUrl }, key);

describe("stage readiness through both tunnels", () => {
  it("R-TEL-24: reads the live allowance without ringing, spending a call or printing credentials", async () => {
    await start();
    await fillAllowance(3);
    const status = await check();
    expect(status.ready).toBe(true);
    expect(status.message).toContain("17");
    expect(status.message).toContain("memory");
    expect(status.message).toContain("Plivo");
    expect(status.message).not.toContain("sk-test");
    expect(status.message).not.toContain(phone);
    expect(await callsRemaining(worker.store, now)).toBe(17);
  });

  it("R-TEL-24: unsigned requests and a different TEL_WORKER_KEY cannot read the diagnostics", async () => {
    await start();
    expect((await GET(new Request(`${appUrl}/api/tel/ready`))).ok).toBe(false);
    expect((await localFetch(`${base}/tel/ready`)).ok).toBe(false);
    worker.callKey = "sk-test-wrong";
    expect(await check()).toMatchObject({ ready: false, message: expect.stringContaining("TEL_WORKER_KEY") });
  });

  it("R-TEL-24: a different session secret, missing carrier and exhausted limit each block readiness", async () => {
    await start();
    worker.secret = "sk-test-wrong";
    worker.authToken = "";
    await fillAllowance(MAX_CALLS_PER_DAY);
    const status = await check();
    expect(status.ready).toBe(false);
    expect(status.message).toContain("SESSION_SECRET");
    expect(status.message).toContain("Plivo");
    expect(status.message).toContain("0 calls");
  });

  it("R-TEL-24: missing speech and unavailable stores are named without leaking errors", async () => {
    await start();
    vi.stubEnv("MOCK", "1");
    for (const store of [getStore(), worker.store]) {
      vi.spyOn(store, "get").mockRejectedValue(new Error("sk-test"));
    }
    const status = await check();
    expect(status.ready).toBe(false);
    expect(status.message).toContain("MOCK");
    expect(status.message).toContain("store");
    expect(status.message).not.toContain("sk-test");
  });

  it.each(["OPENAI_API_KEY", "SARVAM_API_KEY"])("R-TEL-24: a missing %s blocks live signing even if the other recogniser is active", async (name) => {
    await start();
    vi.stubEnv(name, "");
    resetConfigForTests();
    expect(await check()).toMatchObject({ ready: false, message: expect.stringContaining(name) });
  });

  it("R-STORE-3: both verified Redis endpoints must match, without revealing the addresses", async () => {
    await start();
    vi.spyOn(storage, "probeStore").mockResolvedValue("redis");
    const endpoint = vi.spyOn(storage, "storeEndpoint").mockReturnValue("https://private.example");
    const ready = await check();
    expect(ready.ready).toBe(true);
    expect(ready.message).toContain("Redis");
    expect(ready.message).not.toContain("private.example");
    endpoint.mockReturnValueOnce("https://different.example");
    const mismatch = await check();
    expect(mismatch.ready).toBe(false);
    expect(mismatch.message).toContain("different Redis");
    expect(mismatch.message).not.toContain(".example");
  });

  it("R-STORE-3: separate backend types block readiness", async () => {
    await start();
    vi.spyOn(storage, "probeStore").mockImplementation(async (store) => store === worker.store ? "memory" : "redis");
    const result = await check();
    expect(result.ready).toBe(false);
    expect(result.message).toContain("different store");
  });

  it("R-STORE-4: Redis failure names the backend and refuses readiness", async () => {
    await start();
    vi.spyOn(storage, "storeKind").mockReturnValue("redis");
    vi.spyOn(storage, "probeStore").mockRejectedValue(new Error("sk-test"));
    const status = await check();
    expect(status.ready).toBe(false);
    expect(status.message).toContain("Redis store unavailable");
    expect(status.message).not.toContain("sk-test");
  });

  it("R-STORE-4: names a Redis failure reading the call allowance after a successful probe", async () => {
    await start();
    vi.spyOn(storage, "probeStore").mockResolvedValue("redis");
    vi.spyOn(storage, "storeEndpoint").mockReturnValue("https://private.example");
    vi.spyOn(worker.store, "get").mockRejectedValueOnce(new Error("sk-test"));
    const status = await check();
    expect(status.ready).toBe(false);
    expect(status.message).toContain("Worker Redis store unavailable");
    expect(status.message).toContain("Calls left today unknown");
    expect(status.message).not.toContain("sk-test");
  });

  it("R-TEL-24: a stale URL or a dead worker tunnel fails closed", async () => {
    await start();
    worker.publicUrl = "https://old.example";
    expect(await check()).toMatchObject({ ready: false, message: expect.stringContaining("TEL_PUBLIC_URL") });
    vi.stubEnv("TEL_WORKER_URL", "https://elsewhere.example");
    expect(await check()).toMatchObject({ ready: false, message: expect.stringContaining("worker") });
  });

  it("R-TEL-24: reports a single remaining call and makes volatile storage explicit", async () => {
    await start();
    await fillAllowance(MAX_CALLS_PER_DAY - 1);
    const status = await check();
    expect(status.ready).toBe(true);
    expect(status.message).toContain("1 call left");
    expect(status.message).toContain("restart");
  });

  it("R-TEL-24: rejects an otherwise valid previous report and hides probes outside stage runs", async () => {
    await start();
    const real = globalThis.fetch;
    let saved: Response | undefined;
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      const response = await real(url, init);
      if (url === `${appUrl}/api/tel/ready`) saved = response.clone();
      return response;
    });
    expect((await check()).ready).toBe(true);
    vi.stubGlobal("fetch", async () => saved);
    expect((await check()).ready).toBe(false);
    vi.stubEnv("STAGE_APP_URL", "");
    expect((await GET(new Request(`${appUrl}/api/tel/ready`))).status).toBe(404);
    expect((await localFetch(`${base}/tel/ready`)).status).toBe(404);
  });

  it("R-TEL-24: rejects unsafe origins and unsigned tunnel replies", async () => {
    const fake = vi.fn(async () => Response.json({ ready: true, message: "sk-test" }));
    vi.stubGlobal("fetch", fake);
    expect((await checkStage({ appUrl: "http://app.example", workerUrl }, key)).ready).toBe(false);
    expect(fake).not.toHaveBeenCalled();
    const status = await check();
    expect(status.ready).toBe(false);
    expect(status.message).not.toContain("sk-test");
  });
});
