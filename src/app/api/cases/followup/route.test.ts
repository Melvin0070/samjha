import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { SEED_LOAN } from "@/core/loan";
import { createSession } from "@/core/session";
import { resetConfigForTests } from "@/lib/config";
import { decideCase, draftCase } from "../../_lib/cases";
import { listFinishedRecords, saveFinishedRecord } from "../../_lib/record";
import { savePrivateCheck } from "../../_lib/record-private-check";
import { claimRelease } from "../../_lib/record-release-proof";
import { getStore, resetStoreForTests } from "../../_lib/store";
import { resetRateLimitsForTests } from "../../_lib/rate-limit";
import { POST } from "./route";

const CODE = "sk-test-operator";
const NOW = "2026-12-13T12:00:00.000Z";
const START = "http://localhost/api/cases/followup";

beforeEach(() => {
  vi.stubEnv("STAGE_APP_URL", undefined);
  vi.stubEnv("VERCEL", undefined);
  vi.stubEnv("TEL_OFFICER_CODE", CODE);
  vi.stubEnv("TEL_WORKER_URL", "");
  vi.stubEnv("TEL_WORKER_KEY", "");
  resetRateLimitsForTests();
  resetStoreForTests();
  resetConfigForTests();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  resetConfigForTests();
});

async function example(id = "example", chosen = true) {
  const { state } = createSession(SEED_LOAN, "bho", id, NOW, "signing");
  const record = await saveFinishedRecord({
    ...state, status: "passed", signing: { ...state.signing!, insurance: chosen ? "chosen" : "removed" },
  }, { channel: "app" });
  if (!record) throw new Error("Expected completed record");
  const filed = await decideCase(record, await draftCase(record, 500), "yes");
  if (!filed || filed === "cancelled") throw new Error("Expected complaint");
  return { record, ref: filed.ref };
}

function send(recordId: string, action: string, fields: Record<string, unknown> = {}, code = CODE) {
  return POST(new Request(START, {
    method: "POST", headers: { authorization: "Bearer " + code, "content-type": "application/json" },
    body: JSON.stringify({ recordId, action, ...fields }),
  }));
}

async function privateDemo() {
  const { state } = createSession(SEED_LOAN, "hi", "private-demo", NOW, "signing");
  const passed = { ...state, status: "passed" as const };
  const store = getStore();
  const record = await saveFinishedRecord(passed, { channel: "app" }, store);
  if (!record) throw new Error("Expected completed app record");
  return { record, passed, store };
}

it("R-TEL-34: only the stage operator may invite the test phone for an exact released record", async () => {
  vi.stubEnv("TEL_WORKER_URL", "https://worker.test");
  vi.stubEnv("TEL_WORKER_KEY", "sk-test-worker");
  const fetcher = vi.fn<typeof fetch>(async () => Response.json({
    ref: "private_6ef05ee8-3d19-45a9-8089-c7e433df9c0b", extra: "must not leak",
  }));
  vi.stubGlobal("fetch", fetcher);
  const { record, passed, store } = await privateDemo();
  const review = async () => (await send(record.id, "review")).json();
  expect(await review()).toMatchObject({ canStartPrivateCheck: false, privateCheck: null });
  expect((await send(record.id, "private-start")).status).toBe(503);
  vi.stubEnv("STAGE_APP_URL", "https://stage.test");
  expect((await send(record.id, "private-start", {}, "wrong")).status).toBe(403);
  expect((await send(record.id, "private-start", { to: "arbitrary" })).status).toBe(400);
  expect((await send(record.id, "private-start")).status).toBe(409);
  expect(fetcher).not.toHaveBeenCalled();
  expect(await claimRelease(store, passed)).toBe(true);
  expect(await review()).toMatchObject({ canStartPrivateCheck: true, privateCheck: null });
  const accepted = await send(record.id, "private-start");
  expect(accepted.status).toBe(200);
  expect(await accepted.json()).toEqual({ status: "accepted" });
  expect(fetcher).toHaveBeenCalledOnce();
  expect(fetcher).toHaveBeenCalledWith("https://worker.test/tel/private-check", expect.objectContaining({
    method: "POST", redirect: "error", headers: expect.objectContaining({ authorization: "Bearer sk-test-worker" }),
    body: JSON.stringify({ recordId: record.id }),
  }));
  vi.stubEnv("VERCEL", "1");
  resetConfigForTests();
  expect(await review()).toMatchObject({ canStartPrivateCheck: false });
  expect((await send(record.id, "private-start")).status).toBe(503);
  expect(fetcher).toHaveBeenCalledOnce();
});

it("R-TEL-34: a malformed or uncertain reply cannot look accepted, and only the sealed outcome refreshes", async () => {
  vi.stubEnv("STAGE_APP_URL", "https://stage.test");
  vi.stubEnv("TEL_WORKER_URL", "https://worker.test");
  vi.stubEnv("TEL_WORKER_KEY", "sk-test-worker");
  const fetcher = vi.fn<typeof fetch>(async () => Response.json({ ref: "must-not-leak" }));
  vi.stubGlobal("fetch", fetcher);
  const { record, passed, store } = await privateDemo();
  expect(await claimRelease(store, passed)).toBe(true);
  const malformed = await send(record.id, "private-start");
  expect(malformed.status).toBe(409);
  expect(await malformed.text()).not.toContain("must-not-leak");
  expect(fetcher).toHaveBeenCalledOnce();
  fetcher.mockRejectedValueOnce(new Error("uncertain carrier request"));
  expect((await send(record.id, "private-start")).status).toBe(409);
  expect(fetcher).toHaveBeenCalledTimes(2);

  await savePrivateCheck(store, record, { result: "referred", step: "no_extra_fee" }, NOW);
  expect((await send(record.id, "review", {}, "wrong")).status).toBe(403);
  const review = await (await send(record.id, "review")).json();
  expect(review).toMatchObject({
    canStartPrivateCheck: false,
    privateCheck: { result: "referred", step: "no_extra_fee", at: NOW, desk: "non_sales", ref: expect.any(String) },
  });
  expect((await send(record.id, "private-start")).status).toBe(409);
  expect(fetcher).toHaveBeenCalledTimes(2);
});

it("R-HELP-23, R-PAY-6: unavailable without an operator code, denied for the wrong code or an invented record", async () => {
  const { record } = await example();
  expect((await send(record.id, "review", {}, "wrong")).status).toBe(403);
  expect((await send("unknown", "start")).status).toBe(404);
  vi.stubEnv("TEL_OFFICER_CODE", "");
  expect((await send(record.id, "start")).status).toBe(503);
});

it("R-HELP-23: verifies the check and case before sealing one approved decision and refuses conflicting edits", async () => {
  const { record, ref } = await example();
  expect((await send(record.id, "decide", { ref, decision: "wire money" })).status).toBe(400);
  expect((await send(record.id, "decide", { ref: "unknown", decision: "upheld" })).status).toBe(404);
  const save = () => send(record.id, "decide", { ref, decision: "upheld" });
  const [a, b] = await Promise.all([save(), save()]);
  expect(a.ok && b.ok).toBe(true);
  expect((await send(record.id, "decide", { ref, decision: "not_upheld" })).status).toBe(409);
  const status = await (await send(record.id, "review")).json();
  expect(status.decisions).toEqual([{ ref, decision: "upheld", at: expect.any(String) }]);
  expect(status.canNotify).toBe(false);
  expect((await send(record.id, "notify", { ref })).status).toBe(503);
  expect(await listFinishedRecords()).toEqual([record]);
});

it("R-HELP-23: a phone request is explicit, targets only the authenticated worker and is safe to retry", async () => {
  vi.stubEnv("TEL_WORKER_URL", "https://worker.test");
  vi.stubEnv("TEL_WORKER_KEY", "sk-test-worker");
  const fetcher = vi.fn<typeof fetch>(async () => Response.json({ ref: "worker-request", private: "must not leak" }));
  vi.stubGlobal("fetch", fetcher);
  const { record, ref } = await example();
  expect((await send(record.id, "notify", { ref })).status).toBe(409);
  await send(record.id, "decide", { ref, decision: "not_upheld" });
  expect((await send(record.id, "notify", { ref, to: "arbitrary", text: "arbitrary" })).status).toBe(400);
  expect(fetcher).not.toHaveBeenCalled();
  const notify = () => send(record.id, "notify", { ref });
  const results = await Promise.all([notify(), notify()]);
  expect(results.some((response) => response.ok)).toBe(true);
  expect(fetcher).toHaveBeenCalledOnce();
  expect(fetcher).toHaveBeenCalledWith("https://worker.test/tel/decision", expect.objectContaining({
    redirect: "error", headers: expect.objectContaining({ authorization: "Bearer sk-test-worker" }),
  }));
  const notification = JSON.parse(String(fetcher.mock.calls[0][1]?.body));
  expect(notification).toEqual({
    sessionId: record.id, lang: record.lang, ledgerHead: record.head, decision: "not_upheld",
    notificationId: expect.stringMatching(/^[a-f0-9]{64}$/),
  });
  const second = await decideCase(record, await draftCase(record, 500), "yes");
  if (!second || second === "cancelled") throw new Error("Expected second case");
  await send(record.id, "decide", { ref: second.ref, decision: "not_upheld" });
  fetcher.mockResolvedValueOnce(Response.json({ error: "voice unavailable" }, { status: 503 }));
  expect((await send(record.id, "notify", { ref: second.ref })).status).toBe(503);
  expect((await send(record.id, "notify", { ref: second.ref })).status).toBe(200);
  const retry = JSON.parse(String(fetcher.mock.calls[2][1]?.body));
  expect(retry).toEqual(JSON.parse(String(fetcher.mock.calls[1][1]?.body)));
  expect(retry.notificationId).toMatch(/^[a-f0-9]{64}$/);
  expect(retry.notificationId).not.toBe(notification.notificationId);
  for (const result of results) expect(await result.text()).not.toContain("must not leak");
});

it("R-PAY-6: prompts are bound to the verified record and the operator's replies become one sealed summary", async () => {
  const { record } = await example();
  const other = await example("other");
  const start = await (await send(record.id, "start")).json();
  expect(start.questions).toHaveLength(2);
  expect(start.questions[1]).toMatchObject({ lang: "bho", text: expect.stringContaining("बीमा"), audioTicket: expect.any(String) });
  const replies = { receipt: start.receipt, loan: "हाँ", insurance: "maybe yes private-marker" };
  expect((await send(other.record.id, "complete", replies)).status).toBe(409);
  expect((await send(record.id, "complete", { ...replies, insurance: undefined })).status).toBe(400);
  const write = vi.spyOn(getStore(), "setIfAbsent");
  const save = async () => (await send(record.id, "complete", replies)).json();
  const [a, b] = await Promise.all([save(), save()]);
  expect(a.checkBack).toEqual(b.checkBack);
  expect(a.checkBack).toMatchObject({ loan: "yes", insurance: "unclear", at: expect.any(String) });
  expect(JSON.stringify(write.mock.calls)).not.toContain("private-marker");
  expect((await (await send(record.id, "review")).json()).checkBack).toEqual(a.checkBack);
  const [key, raw] = write.mock.calls[0];
  await getStore().set(key, raw.replace('"yes"', '"no"'));
  expect((await send(record.id, "review")).status).toBe(503);
});

it("R-PAY-6: no selected insurance means a single question and no invented add-on answer", async () => {
  const { record } = await example("removed", false);
  const { receipt, questions } = await (await send(record.id, "start")).json();
  expect(questions).toHaveLength(1);
  expect((await send(record.id, "complete", { receipt, loan: "no", insurance: "yes" })).status).toBe(400);
  const result = await (await send(record.id, "complete", { receipt, loan: "नहीं" })).json();
  expect(result.checkBack).toMatchObject({ loan: "no", insurance: null });
});

it("R-HELP-23: ambiguous carrier acceptance stays reserved even on a worker store outage", async () => {
  const { record, ref } = await example();
  vi.stubEnv("TEL_WORKER_URL", "https://worker.test");
  vi.stubEnv("TEL_WORKER_KEY", "sk-test-worker");
  const fetcher = vi.fn(async () => Response.json({ error: "store unavailable" }, { status: 503 }));
  vi.stubGlobal("fetch", fetcher);
  await send(record.id, "decide", { ref, decision: "upheld" });
  for (let attempt = 0; attempt < 2; attempt++) {
    expect((await send(record.id, "notify", { ref })).status).toBe(409);
  }
  expect(fetcher).toHaveBeenCalledOnce();
});
