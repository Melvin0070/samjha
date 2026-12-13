import { expect, it, vi } from "vitest";
import { memoryStore } from "@/app/api/_lib/store";
import { SEED_LOAN } from "@/core/loan";
import { createSession } from "@/core/session";
import {
  callsRemaining, callPlan, callView, linkCall, MAX_CALLS_PER_DAY, MAX_CALLS_PER_SESSION,
  placeCall, reviseAndRing, savedAsk, type PlaceDeps,
} from "./place";

const START = Date.parse("2026-12-13T23:59:59Z");
const AFTER_MIDNIGHT = START + 2_000;
const AFTER_RING_TIMEOUT = START + 76_000;
const ask = (sessionId = "session-demo") => ({ sessionId, lang: "hi" as const, ledgerHead: "ab".repeat(32) });

function setup() {
  let serial = 0;
  let now = START;
  const deps: PlaceDeps = {
    store: memoryStore(() => now),
    nowMs: () => now,
    newRef: () => `test-ref-${++serial}`,
    publicUrl: "https://tel.example",
    carrier: { authId: "MA-test", authToken: "sk-test", from: `+9180${"1".repeat(8)}` },
    demoPhone: `+91${"7".repeat(8)}12`,
    send: async () => true,
  };
  return { deps, left: () => callsRemaining(deps.store, now), advance: (time: number) => { now = time; } };
}

it("R-TEL-15: proof precedes dispatch, refusals refund both limits and ambiguity holds a reservation", async () => {
  const { deps, left } = setup();
  const pending = Promise.withResolvers<boolean>();
  const started = Promise.withResolvers<void>();
  const call = placeCall({ ...deps, send: async () => {
    started.resolve();
    return pending.promise;
  } }, ask());
  await started.promise;
  expect(await savedAsk(deps.store, "test-ref-1")).toMatchObject({ sent: null, sessionId: ask().sessionId });
  expect(await left()).toBe(MAX_CALLS_PER_DAY - 1);
  pending.resolve(false);
  expect(await call).toMatchObject({ ok: false, status: 502 });
  expect(await savedAsk(deps.store, "test-ref-1")).toMatchObject({ sent: false });
  expect(await left()).toBe(MAX_CALLS_PER_DAY);

  const uncertain = { ...deps, send: async () => { throw new Error("timeout"); } };
  expect(await placeCall(uncertain, ask())).toMatchObject({ ok: false });
  expect(await savedAsk(deps.store, "test-ref-2")).toMatchObject({ sent: null });
  const results = await Promise.all(Array.from({ length: MAX_CALLS_PER_SESSION + 1 }, () => placeCall(deps, ask())));
  expect(results.filter((result) => result.ok)).toHaveLength(MAX_CALLS_PER_SESSION - 1);
  expect(await left()).toBe(MAX_CALLS_PER_DAY - MAX_CALLS_PER_SESSION);
});

it("R-TEL-15: concurrent sessions cannot overbook the day, and a full day does not spend tomorrow's session slots", async () => {
  const { deps, left, advance } = setup();
  const send = vi.fn(deps.send);
  const results = await Promise.all(Array.from({ length: MAX_CALLS_PER_DAY + 1 }, (_, i) =>
    placeCall({ ...deps, send }, ask(`another-session-${i}`))));
  expect(results.filter((result) => result.ok)).toHaveLength(MAX_CALLS_PER_DAY);
  expect(send).toHaveBeenCalledTimes(MAX_CALLS_PER_DAY);
  expect(await left()).toBe(0);
  expect(await placeCall(deps, ask())).toMatchObject({ ok: false, status: 429 });
  advance(AFTER_MIDNIGHT);
  expect(await left()).toBe(MAX_CALLS_PER_DAY);
  for (let n = 0; n < MAX_CALLS_PER_SESSION; n += 1) expect((await placeCall(deps, ask())).ok).toBe(true);
  expect(await placeCall(deps, ask())).toMatchObject({ ok: false, status: 429 });
});

it("R-TEL-15: a failed proof write places no call and leaves no reservation", async () => {
  const { deps, left } = setup();
  const send = vi.fn(deps.send);
  vi.spyOn(deps.store, "set").mockRejectedValueOnce(new Error("unavailable"));
  await expect(placeCall({ ...deps, send }, ask())).rejects.toThrow("unavailable");
  expect(send).not.toHaveBeenCalled();
  expect(await left()).toBe(MAX_CALLS_PER_DAY);
});

async function refusedCall(deps: PlaceDeps) {
  const first = await placeCall(deps, { ...ask(), flow: "signing" });
  if (!first.ok) throw new Error(first.error);
  const wanted = { sessionId: ask().sessionId, ref: first.ref };
  const { store } = deps;
  await linkCall(store, first.ref, "first-call");
  const { state } = createSession(SEED_LOAN, "hi", wanted.sessionId, new Date(START).toISOString(), "signing");
  const session = {
    ...state, status: "changed", signing: { ...state.signing, insurance: "not_chosen" },
    facts: state.facts.map((fact) => ({ ...fact, status: "passed" })),
  };
  await store.set("call:first-call", JSON.stringify({ version: 1, outcome: "changed", endReason: "finished", session }));
  return wanted;
}

it("R-TEL-23: racing revisions cannot replace the winning request, and a carrier refusal can be retried", async () => {
  const { deps, left } = setup();
  const wanted = await refusedCall(deps);
  const { store } = deps;
  expect(await reviseAndRing({ ...deps, send: async () => false }, wanted)).toMatchObject({ status: 502 });
  expect(await callView(store, wanted.ref, START)).toMatchObject({ canRevise: true });

  // Force a stale read in the second request if the refusal is checked before claiming it.
  const get = store.get;
  const winner = Promise.withResolvers<void>();
  let reads = 0;
  store.get = async (key) => {
    const value = await get(key);
    if (key === `call:revised:${wanted.ref}` && ++reads === 2) await winner.promise;
    return value;
  };
  const firstClick = reviseAndRing(deps, wanted);
  const secondClick = reviseAndRing(deps, wanted);
  const result = await firstClick;
  winner.resolve();
  expect(result.ok).toBe(true);
  expect(await secondClick).toMatchObject({ ok: false, status: 409 });
  expect(await left()).toBe(MAX_CALLS_PER_DAY - 2);
  expect(await callView(store, wanted.ref, START)).toMatchObject({ canRevise: false });
});

it("R-TEL-23: a carrier call keeps its original request and must match the issued stream reference", async () => {
  const { deps } = setup();
  const original = await placeCall(deps, { ...ask(), flow: "signing" });
  const other = await placeCall(deps, ask());
  if (!original.ok || !other.ok) throw new Error("Missing test request");
  expect(await linkCall(deps.store, original.ref, "call-1")).toBe(true);
  expect(await linkCall(deps.store, other.ref, "call-1")).toBe(false);
  expect(await linkCall(deps.store, original.ref, "call-1")).toBe(true);
  expect(await callPlan(deps.store, "call-1", other.ref)).toBeNull();
  expect(await callPlan(deps.store, "call-1", original.ref)).toEqual({ flow: "signing" });
  expect(await linkCall(deps.store, other.ref, "call-2")).toBe(true);
  await deps.store.del(`call:ref:${original.ref}`);
  expect(await callPlan(deps.store, "call-1", original.ref)).toBeNull();
});

it("R-TEL-23: a missing or malformed opening cannot silently start on the original terms", async () => {
  const { deps } = setup();
  const placed = await placeCall(deps, { ...ask(), flow: "signing", revises: "missing-ref" });
  if (!placed.ok) throw new Error(placed.error);
  await linkCall(deps.store, placed.ref, "call-revised");
  for (const opening of ["null", "{}", '{"state":{},"say":[]}']) {
    await deps.store.set(`call:open:${placed.ref}`, opening);
    expect(await callPlan(deps.store, "call-revised", placed.ref)).toMatchObject({ lost: true });
  }
});

it("R-TEL-23: an answer racing its replacement cannot open a superseded revision", async () => {
  const { deps, advance } = setup();
  const wanted = await refusedCall(deps);
  const { store } = deps;
  const old = await reviseAndRing(deps, wanted);
  if (!old.ok) throw new Error(old.error);
  advance(AFTER_RING_TIMEOUT);

  // Pause the webhook after reading its request but before claiming its call ID.
  const claim = store.setIfAbsent;
  const ready = Promise.withResolvers<void>();
  const resume = Promise.withResolvers<void>();
  store.setIfAbsent = async (key, value, ttl) => {
    if (key === `call:ref:${old.ref}` && value === "late-call") {
      ready.resolve();
      await resume.promise;
    }
    return claim(key, value, ttl);
  };
  const linking = linkCall(store, old.ref, "late-call");
  await ready.promise;
  const current = await reviseAndRing(deps, wanted);
  resume.resolve();
  if (!current.ok) throw new Error(current.error);
  expect(await linking).toBe(false);
  expect(await callPlan(store, "late-call", old.ref)).toBeNull();
  expect(await linkCall(store, current.ref, "new-call")).toBe(true);
  expect(await callPlan(store, "new-call", current.ref)).toMatchObject({ resume: { state: { signing: { insurance: "removed" } } } });

  await store.del(`call:revised:${wanted.ref}`);
  expect(await callPlan(store, "new-call", current.ref)).toBeNull();
  expect(await linkCall(store, current.ref, "new-call")).toBe(false);
});

it("R-TEL-23: an answer that wins the race prevents a second carrier request", async () => {
  const { deps, advance } = setup();
  const wanted = await refusedCall(deps);
  const old = await reviseAndRing(deps, wanted);
  if (!old.ok) throw new Error(old.error);
  advance(AFTER_RING_TIMEOUT);
  const { store } = deps;
  const get = store.get;
  const send = vi.fn(deps.send);
  let delayed = true;
  store.get = async (key) => {
    const result = await get(key);
    if (key === `call:ref:${old.ref}` && delayed) {
      delayed = false;
      expect(await linkCall(store, old.ref, "answered")).toBe(true);
    }
    return result;
  };
  expect(await reviseAndRing({ ...deps, send }, wanted)).toMatchObject({ status: 409 });
  expect(send).not.toHaveBeenCalled();
  expect(await callPlan(store, "answered", old.ref)).toMatchObject({ flow: "signing" });
});
