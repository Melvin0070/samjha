import { afterEach, expect, it, vi } from "vitest";
import { appendTurn, verifyLedger } from "@/core/ledger";
import { BANK_LOAN, SECOND_LOAN, SEED_LOAN } from "@/core/loan";
import { createSession, reviseSigningLoan } from "@/core/session";
import type { SessionState } from "@/core/types";
import { resetConfigForTests } from "@/lib/config";
import { buildFinishedRecord, listFinishedRecords, saveFinishedRecord, verifyFinishedRecord } from "./record";
import { memoryStore } from "./store";

const START = "2026-12-13T00:00:00.000Z";
const END = "2026-12-13T00:03:00.000Z";
const LATER = "2026-12-13T00:04:00.000Z";
const APP = { channel: "app" } as const;
const PRIVATE = "private-test-marker";

function closed(): SessionState {
  const { state } = createSession(SEED_LOAN, "hi", PRIVATE, START, "signing");
  const ledger = appendTurn(state.ledger, {
    speaker: "borrower", lang: "hi", factId: "insurance", channel: "typed", ts: END,
    textEn: PRIVATE, textOrig: PRIVATE, sources: [{ provider: PRIVATE, text: PRIVATE }], verdict: "void",
  });
  return {
    ...state, ledger, status: "changed", callId: PRIVATE, reviewReason: PRIVATE,
    facts: state.facts.map((fact) => ({ ...fact, status: "passed", conceptsPassed: [PRIVATE] })),
    signing: { ...state.signing!, insurance: "not_chosen" },
    coachingFlags: [{ seq: ledger.length - 1, factId: "insurance", evidence: PRIVATE }],
  };
}

afterEach(() => {
  vi.unstubAllEnvs();
  resetConfigForTests();
});

it("R-REC-3, R-REC-4: saves a complete derived chain and safe summaries without words, identifiers or evidence", async () => {
  const store = memoryStore();
  const state = closed();
  const input = { ...state, audio: PRIVATE, image: PRIVATE, token: PRIVATE, officer: PRIVATE };
  const write = vi.spyOn(store, "setIfAbsent");
  const append = vi.spyOn(store, "append");
  const record = await saveFinishedRecord(input, APP, store);
  expect(record).toMatchObject({
    version: 1, demo: true, seeded: false, channel: "app", outcome: "changed", insurance: "not_chosen",
    coachingFlags: [{ factId: "insurance", seq: state.ledger.length - 1 }], startedAt: START, endedAt: END,
  });
  if (!record) throw new Error("No finished record");
  const persisted = JSON.stringify([append.mock.calls, write.mock.calls]);
  for (const forbidden of [PRIVATE, SEED_LOAN.borrowerName, SEED_LOAN.id, "sources", "evidence"]) {
    expect(persisted).not.toContain(forbidden);
  }
  expect(record.ledger).toHaveLength(state.ledger.length);
  expect(record.ledger.at(-1)).toMatchObject({ verdict: "void", speaker: "borrower", factId: "insurance" });
  expect(verifyLedger(record.ledger)).toBe(true);
  expect(verifyFinishedRecord(record)).toEqual({ valid: true, brokenTurn: null });
  expect(await listFinishedRecords(store)).toEqual([record]);
});

it("R-REC-3: retries share the winning record and a revised check ending is distinct", async () => {
  const store = memoryStore();
  const changed = closed();
  const [a, b] = await Promise.all([END, LATER].map((endedAt) => saveFinishedRecord(changed, { ...APP, endedAt }, store)));
  expect(a).toEqual(b);
  const revision = reviseSigningLoan(changed, LATER);
  if (!revision) throw new Error("No revised terms");
  expect(await saveFinishedRecord(revision.state, APP, store)).toBeNull();
  const passed = await saveFinishedRecord({ ...revision.state, status: "passed" }, APP, store);
  expect(passed).toMatchObject({ outcome: "passed", insurance: "removed" });
  expect(passed?.id).not.toBe(a?.id);
  expect(await listFinishedRecords(store)).toEqual([passed, a]);
});

it("R-REC-5: an identity referral is sealed alongside the check outcome without retaining the camera evidence", async () => {
  const store = memoryStore();
  const state = closed();
  const record = await saveFinishedRecord({ ...state, status: "passed", identity: {
    case: "doubtful", next: "person", faceMatched: false,
    challengeId: PRIVATE, headTurn: "seen", mouthMovement: "not_seen",
  } }, APP, store);
  if (!record) throw new Error("Missing record");
  expect(record.outcome).toBe("passed");
  expect(record.identity).toEqual({ case: "doubtful", next: "person", faceMatched: false });
  expect(JSON.stringify(record)).not.toMatch(/private-test-marker|challengeId|headTurn|mouthMovement/u);
  expect(await listFinishedRecords(store)).toEqual([record]);
  expect(verifyFinishedRecord(record).valid).toBe(true);
  const { identity, ...withoutIdentity } = record;
  expect(verifyFinishedRecord(withoutIdentity).valid).toBe(false);
  expect(verifyFinishedRecord({ ...record, identity: { ...identity!, next: "continue" } }).valid).toBe(false);
  const legacy = buildFinishedRecord(state, APP);
  if (!legacy) throw new Error("Missing legacy record");
  expect(legacy).not.toHaveProperty("identity");
  expect(verifyFinishedRecord(legacy).valid).toBe(true);
});

it("R-REC-3: a call ending during an active check records the actual hang-up time", async () => {
  const store = memoryStore();
  const { state } = createSession(SECOND_LOAN, "bho", "hangup", START);
  const record = await saveFinishedRecord(state, { channel: "phone", outcome: "not_finished", endedAt: END }, store);
  expect(record).toMatchObject({ outcome: "not_finished", channel: "phone", lang: "bho", startedAt: START, endedAt: END });
  expect(await listFinishedRecords(store)).toEqual([record]);
});

it("R-REC-3, R-REC-4, R-COMP-7: a revision keeps its product and safe summaries of permitted clause facts", async () => {
  const { state } = createSession(BANK_LOAN, "hi", "clause-revision", START, "signing");
  const ledger = appendTurn(state.ledger, {
    speaker: "borrower", lang: "hi", factId: "others_owe", channel: "typed", ts: END,
    textEn: PRIVATE, textOrig: PRIVATE, verdict: "pass",
  });
  const changed: SessionState = {
    ...state, status: "changed", ledger,
    facts: state.facts.map((fact) => ({ ...fact, status: "passed" })),
    signing: { ...state.signing!, insurance: "not_chosen" },
    coachingFlags: [{ seq: ledger.length - 1, factId: "can_change", evidence: PRIVATE }],
  };
  const revised = reviseSigningLoan(changed, LATER);
  if (!revised) throw new Error("No revised terms");
  const record = buildFinishedRecord(revised.state, { ...APP, outcome: "not_finished" });
  if (!record) throw new Error("Missing record");
  expect(record.product).toBe("Bank loan");
  expect(record.facts.map((fact) => fact.factId).slice(-2)).toEqual(["can_change", "others_owe"]);
  expect(record.ledger).toContainEqual(expect.objectContaining({ factId: "others_owe", verdict: "pass" }));
  expect(record.coachingFlags).toEqual([{ factId: "can_change", seq: ledger.length - 1 }]);
  expect(JSON.stringify(record)).not.toContain(PRIVATE);
  expect(verifyFinishedRecord(record).valid).toBe(true);
  expect(verifyFinishedRecord({ ...record, product: "Microfinance" }).valid).toBe(false);
});

it("R-COMP-7: a revision-like ID without a matching server revision does not change the fallback product", () => {
  const { state } = createSession(BANK_LOAN, "hi", "unknown-product", START, "signing");
  const loan = { ...state.loan, id: `${BANK_LOAN.id}-r7` };
  const record = buildFinishedRecord({ ...state, loan }, { ...APP, outcome: "not_finished" });
  expect(record?.product).toBe("Microfinance");
});

it("R-REC-4: a clause from a different loan is not a permitted record fact", () => {
  const state = closed();
  const ledger = appendTurn(state.ledger, {
    speaker: "borrower", lang: "hi", factId: "others_owe", channel: "typed", ts: LATER,
    textEn: PRIVATE, textOrig: PRIVATE, verdict: "pass",
  });
  expect(() => buildFinishedRecord({ ...state, ledger }, APP)).toThrow("Invalid record metadata");
});

it("R-REC-3: interrupted writes leave no half record and a retry can complete the index", async () => {
  const store = memoryStore();
  const state = closed();
  vi.spyOn(store, "append").mockRejectedValueOnce(new Error("index unavailable"));
  const save = vi.spyOn(store, "setIfAbsent").mockRejectedValueOnce(new Error("body unavailable"));
  await expect(saveFinishedRecord(state, APP, store)).rejects.toThrow("index unavailable");
  expect(save).not.toHaveBeenCalled();
  await expect(saveFinishedRecord(state, APP, store)).rejects.toThrow("body unavailable");
  expect(await listFinishedRecords(store)).toEqual([]);
  const result = await saveFinishedRecord(state, APP, store);
  expect(await listFinishedRecords(store)).toEqual([result]);
});

it("R-REC-3: the seal covers the exact chain and summary, and identifies the first edited turn", async () => {
  const store = memoryStore();
  const record = await saveFinishedRecord(closed(), APP, store);
  if (!record) throw new Error("No finished record");
  const copy = structuredClone(record);
  copy.ledger[1].textEn = "Edited";
  expect(verifyFinishedRecord(copy)).toEqual({ valid: false, brokenTurn: 1 });
  for (const change of [
    { outcome: "passed" }, { insurance: "chosen" }, { coachingFlags: [] }, { facts: [] }, { branch: "Gaya" },
    { startedAt: END }, { endedAt: LATER }, { channel: "phone" }, { seeded: true }, { demo: false }, { head: "fake" },
    { seal: "" }, { id: "other" }, { ledger: record.ledger.slice(0, -1) },
  ]) {
    expect(verifyFinishedRecord({ ...record, ...change } as typeof record).valid).toBe(false);
  }
  expect(verifyFinishedRecord(record).valid).toBe(true);
  vi.stubEnv("SESSION_SECRET", "sk-test-another");
  resetConfigForTests();
  expect(verifyFinishedRecord(record).valid).toBe(false);
});

it("R-REC-3, R-REC-4: a corrupted source ledger or unsafe metadata cannot be re-sealed", async () => {
  const store = memoryStore();
  const state = closed();
  await expect(saveFinishedRecord(state, { ...APP, endedAt: PRIVATE }, store)).rejects.toThrow();
  state.ledger[0].textEn = "altered";
  await expect(saveFinishedRecord(state, APP, store)).rejects.toThrow();
  expect(await listFinishedRecords(store)).toEqual([]);
});

it("R-REC-3: seeded examples can be verified without joining the live index", async () => {
  const state = closed();
  const example = buildFinishedRecord(state, { ...APP, seeded: true });
  if (!example) throw new Error("Missing example");
  expect(example.seeded).toBe(true);
  expect(verifyFinishedRecord(example).valid).toBe(true);
  expect(buildFinishedRecord(state, { ...APP, seeded: true })).toEqual(example);
  expect(buildFinishedRecord(state, APP)?.id).not.toBe(example.id);
  expect(await listFinishedRecords()).toEqual([]);
});

it("R-REC-3, R-REC-4: a corrupted stored body is neither returned as a retry nor listed as a valid result", async () => {
  const store = memoryStore();
  const state = closed();
  const write = vi.spyOn(store, "setIfAbsent");
  const record = await saveFinishedRecord(state, APP, store);
  if (!record) throw new Error("Missing record");
  await store.set(write.mock.calls[0][0], JSON.stringify({ ...record, note: PRIVATE }));
  await expect(saveFinishedRecord(state, APP, store)).rejects.toThrow("Invalid stored record");
  await expect(listFinishedRecords(store)).rejects.toThrow("Invalid stored record");
  expect(write).toHaveBeenCalledTimes(1);
});

it("R-OFF-5: the sealed record flags answers held offline, keeps a bad device time as unknown, and never changes the outcome", () => {
  const state = closed();
  const plain = buildFinishedRecord(state, APP)!;
  expect(plain.offlineHeld).toBeUndefined();
  const held = buildFinishedRecord({
    ...state,
    offlineHeld: [
      { factId: "insurance", heldAt: "2026-12-13T00:01:00.000Z", gradedAt: END },
      { factId: "insurance", heldAt: "forged<script>", gradedAt: END },
    ],
  }, APP)!;
  expect(held.offlineHeld).toEqual([
    { factId: "insurance", heldAt: "2026-12-13T00:01:00.000Z", gradedAt: END },
    { factId: "insurance", heldAt: "unknown", gradedAt: END },
  ]);
  expect(held.outcome).toBe(plain.outcome);
  expect(held.facts).toEqual(plain.facts);
  expect(verifyFinishedRecord(held).valid).toBe(true);
  expect(verifyFinishedRecord({ ...held, offlineHeld: undefined }).valid).toBe(false);
});

it("R-OFF-5: an offline entry for a fact the check does not have cannot be sealed", () => {
  const state = closed();
  expect(() => buildFinishedRecord({
    ...state, offlineHeld: [{ factId: "made_up" as "insurance", heldAt: END, gradedAt: END }],
  }, APP)).toThrow();
});
