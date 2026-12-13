import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ledgerHead } from "@/core/ledger";
import { BANK_LOAN, GOLD_LOAN, LOANS, SEED_LOAN } from "@/core/loan";
import { sampleId } from "@/core/samples";
import { createSession, reviseSigningLoan } from "@/core/session";
import { FACT_ORDER, type Clause, type Loan, type SessionState } from "@/core/types";
import type { ReleaseResponse } from "@/lib/api-types";
import { resetConfigForTests } from "@/lib/config";
import { sealLedgerHead, signState } from "@/lib/token";
import { resetRateLimitsForTests } from "../_lib/rate-limit";
import { buildFinishedRecord, saveFinishedRecord } from "../_lib/record";
import { findReleasedDemoRecord } from "../_lib/record-release-proof";
import { boundLoan, payoutKey } from "../_lib/record-lender";
import { draftKey, exampleFigures } from "../_lib/record-review";
import { registerSession, resetSessionsForTests } from "../_lib/session-store";
import { getStore, resetStoreForTests } from "../_lib/store";
import { gradeTurn } from "../_lib/turn-engine";
import { POST } from "./route";

const started = () => createSession(boundLoan(SEED_LOAN), "hi", "release-test", "2026-12-13T00:00:00Z").state;

async function passTerms(state: SessionState): Promise<SessionState> {
  for (const fact of FACT_ORDER) {
    const result = await gradeTurn(state, { kind: "sample", id: sampleId(fact, "hi", "correct") });
    if (!result.ok) throw new Error(result.error);
    state = result.result.state;
  }
  return state;
}

function withAllPasses(loan: Loan): SessionState {
  const { state } = createSession(boundLoan(loan), "hi", "release-clauses", "2026-12-13T00:00:00Z");
  return { ...state, status: "passed", facts: state.facts.map((fact) => ({ ...fact, status: "passed" })) };
}

const passed = () => passTerms(started());

const atConsent = () => passTerms(createSession(boundLoan(SEED_LOAN), "hi", "release-test", "2026-12-13T00:00:00Z", "signing").state);

async function choseInsurance(state: SessionState) {
  const result = await gradeTurn(state, { kind: "text", text: "हाँ, मैंने बीमा चुना था।" });
  if (!result.ok) throw new Error(result.error);
  expect(result.result.state.status).toBe("passed");
  return result.result.state;
}

async function rechecked(state: SessionState) {
  const refused = await gradeTurn(state, { kind: "sample", id: "consent.hi.refused" });
  if (!refused.ok) throw new Error(refused.error);
  const revised = reviseSigningLoan(refused.result.state, new Date().toISOString());
  if (!revised) throw new Error("Expected the revised offer");
  const recheck = await gradeTurn(revised.state, { kind: "sample", id: "revised-cash.hi.correct" });
  if (!recheck.ok) throw new Error(recheck.error);
  expect(recheck.result.state.status).toBe("passed");
  return recheck.result.state;
}

function post(token: string) {
  return POST(new Request("http://localhost/api/release", {
    method: "POST",
    body: JSON.stringify({ token, status: "passed", demo: false }),
  }));
}

async function release(token: string): Promise<ReleaseResponse> {
  const response = await post(token);
  expect(response.status).toBe(200);
  return response.json();
}

beforeEach(() => {
  vi.stubEnv("MOCK", "1");
  vi.stubEnv("SESSION_SECRET", "sk-test");
  resetConfigForTests();
  resetRateLimitsForTests();
  resetSessionsForTests();
  resetStoreForTests();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  resetConfigForTests();
  resetStoreForTests();
  resetSessionsForTests();
});

describe("POST /api/release", () => {
  it("R-REL-7: the session claim binds the ID and seal of the exact stored signing result", async () => {
    const state = await choseInsurance(await atConsent());
    const store = getStore();
    const record = await saveFinishedRecord(state, { channel: "app" }, store);
    if (!record) throw new Error("Expected the sealed app record");
    expect(await release(signState(state))).toMatchObject({ released: true });
    const claim = await store.get(`sess:${state.id}:released`);
    expect(claim).toContain(record.id);
    expect(claim).toContain(record.seal);
    expect(await findReleasedDemoRecord(store, record.id)).toEqual(record);
    resetSessionsForTests();
    expect(await release(signState(state))).toMatchObject({ released: false, reason: "already released" });
    expect(await findReleasedDemoRecord(store, record.id)).toEqual(record);

    const replacement = buildFinishedRecord(state, { channel: "app", endedAt: "2026-12-14T00:00:00Z" });
    expect(replacement).toMatchObject({ id: record.id });
    expect(replacement?.seal).not.toBe(record.seal);
    await store.set(`rec:finished:${record.id}`, JSON.stringify(replacement));
    expect(await findReleasedDemoRecord(store, record.id)).toBeNull();
    await store.set(`rec:finished:${record.id}`, JSON.stringify({ ...record, endedAt: "2026-12-14T00:00:00Z" }));
    await expect(findReleasedDemoRecord(store, record.id)).rejects.toThrow("Invalid stored record");
  });

  it("R-REL-7: only one of two signed revisions of the same session can establish proof", async () => {
    const consent = await atConsent();
    const states = await Promise.all([choseInsurance(consent), rechecked(consent)]);
    const store = getStore();
    const records = await Promise.all(states.map((state) => saveFinishedRecord(state, { channel: "app" }, store)));
    const [original, revised] = records;
    if (!original || !revised) throw new Error("Expected both revision records");
    expect(original.id).not.toBe(revised.id);
    const results = await Promise.all(states.map((state) => release(signState(state))));
    expect(results.filter((result) => result.released)).toHaveLength(1);
    for (const [index, record] of [original, revised].entries()) {
      expect(await findReleasedDemoRecord(store, record.id)).toEqual(results[index].released ? record : null);
    }
  });

  it("R-REL-7: an old or unassociated release still refuses duplicates without proving a record", async () => {
    const consent = await atConsent();
    const original = await choseInsurance(consent);
    const store = getStore();
    await store.set(`sess:${original.id}:released`, "1");
    const record = await saveFinishedRecord(original, { channel: "app" }, store);
    if (!record) throw new Error("Expected the sealed app record");
    expect(await release(signState(original))).toMatchObject({ released: false, reason: "already released" });
    expect(await findReleasedDemoRecord(store, record.id)).toBeNull();
    expect(await store.get(`rec:release-lookup:${record.id}`)).toBeNull();

    const withoutRecord = { ...original, id: "missing-record" };
    expect(await release(signState(withoutRecord))).toMatchObject({ released: true });
    const savedLater = await saveFinishedRecord(withoutRecord, { channel: "app" }, store);
    if (!savedLater) throw new Error("Expected the sealed app record");
    expect(await findReleasedDemoRecord(store, savedLater.id)).toBeNull();
    expect(await release(signState(withoutRecord))).toMatchObject({ released: false, reason: "already released" });
  });

  it("R-REL-7: a lookup alone grants no proof, even when the claim reports an unconfirmed write", async () => {
    const state = await rechecked(await atConsent());
    const store = getStore();
    const record = await saveFinishedRecord(state, { channel: "app" }, store);
    if (!record) throw new Error("Expected the revised app record");
    const claim = store.setIfAbsent;
    let committed = false;
    const write = vi.spyOn(store, "setIfAbsent").mockImplementation(async (key, value, ttl) => {
      if (key !== `sess:${state.id}:released`) return claim(key, value, ttl);
      if (committed) await claim(key, value, ttl);
      throw new Error("Private test store error");
    });
    expect(await release(signState(state))).toMatchObject({ released: false, reason: "release store unavailable" });
    expect(await store.get(`rec:release-lookup:${record.id}`)).toBe(`sess:${state.id}:released`);
    expect(await findReleasedDemoRecord(store, record.id)).toBeNull();
    committed = true;
    expect(await release(signState(state))).toMatchObject({ released: false, reason: "release store unavailable" });
    write.mockRestore();
    expect(await findReleasedDemoRecord(store, record.id)).toEqual(record);
    expect(await release(signState(state))).toMatchObject({ released: false, reason: "already released" });
  });
  it("R-REL-4, R-REL-5, R-STORE-2: one concurrent claim wins and the demo seal survives session cache loss", async () => {
    const state = await passed();
    registerSession(state);
    const token = signState(state);
    const results = await Promise.all([release(token), release(token)]);
    expect(results.filter((result) => result.released)).toEqual([{
      released: true,
      reason: "demonstration only: all six passed, but not every answer was her recorded voice",
      demo: true,
      ledgerHead: ledgerHead(state.ledger),
      ledgerSeal: sealLedgerHead(state.ledger),
    }]);
    const refused = { released: false, reason: "already released", ledgerHead: null };
    expect(results).toContainEqual(refused);
    resetSessionsForTests();
    expect(await release(token)).toEqual(refused);
    expect(await getStore().get(`sess:${state.id}:released`)).toBe("1");
  });

  it("R-REL-5: an unconfirmed store write refuses release without a local fallback or leaking the error", async () => {
    const token = signState(await passed());
    const store = getStore();
    const claim = store.setIfAbsent;
    vi.spyOn(store, "setIfAbsent").mockImplementationOnce(async (...args) => {
      await claim(...args);
      throw new Error("sk-test");
    });
    expect(await release(token)).toEqual({ released: false, reason: "release store unavailable", ledgerHead: null });
    expect(await release(token)).toMatchObject({ released: false, reason: "already released" });
  });

  it("R-REC-5, R-ID-18: an advisory camera referral alone does not block release", async () => {
    const state = await passed();
    state.identity = { case: "doubtful", next: "person", faceMatched: false,
      challengeId: null, headTurn: "not_seen", mouthMovement: "seen" };
    expect(await release(signState(state))).toMatchObject({ released: true });
  });

  it.each([
    ["changed", "loan terms changed"],
    ["declined", "borrower declined the loan"],
    ["branch_review", "needs branch review"],
  ] as const)("R-REL-3, R-REL-6: names %s even with six passes, without consuming a release", async (status, reason) => {
    const state = await passed();
    const claim = vi.spyOn(getStore(), "setIfAbsent");
    expect(await release(signState({ ...state, status }))).toEqual({ released: false, reason, ledgerHead: null });
    expect(claim).not.toHaveBeenCalled();
    expect(await release(signState(state))).toMatchObject({ released: true, replayCheck: "unavailable" });
  });

  it("R-REL-2: a forged token, stale head, broken ledger or missing pass cannot claim release", async () => {
    const state = await passed();
    const claim = vi.spyOn(getStore(), "setIfAbsent");
    expect(await release("forged")).toMatchObject({ released: false, reason: "session signature is not valid" });
    const ledger = state.ledger.map((turn, index) => index === 0 ? { ...turn, textOrig: "edited" } : turn);
    expect(await release(signState({ ...state, ledger }))).toMatchObject({ released: false, reason: "ledger does not verify" });
    expect(await release(signState({ ...state, facts: state.facts.slice(1) }))).toMatchObject({ released: false, reason: "not all six facts have passed" });
    registerSession(started());
    const stale = await post(signState(state));
    expect(stale.status).toBe(409);
    expect(await stale.json()).toEqual({ error: "stale session token" });
    expect(claim).not.toHaveBeenCalled();
  });

  it.each([GOLD_LOAN, BANK_LOAN])("R-REL-2: the exact passed facts for $id can release once", async (loan) => {
    const token = signState(withAllPasses(loan));
    expect(await release(token)).toMatchObject({ released: true, reason: "all required facts passed" });
    expect(await release(token)).toMatchObject({ released: false, reason: "already released" });
  });

  it("R-REL-2: a missing, changed, reordered or unpassed clause never claims release", async () => {
    const state = withAllPasses(BANK_LOAN);
    const { facts } = state;
    const last = facts.at(-1)!;
    const wrongFacts = [
      facts.slice(0, FACT_ORDER.length),
      [...facts.slice(0, -1), { ...last, factId: "can_lose" }],
      [...facts.slice(0, -2), last, facts.at(-2)!],
      [...facts.slice(0, -1), { ...last, status: "pending" }],
    ] as const;
    const claim = vi.spyOn(getStore(), "setIfAbsent");
    for (const wrong of wrongFacts) {
      expect(await release(signState({ ...state, facts: [...wrong] }))).toMatchObject({ released: false });
    }
    const seed = await passed();
    const [first, second, ...rest] = seed.facts;
    expect(await release(signState({ ...seed, facts: [second, first, ...rest] }))).toMatchObject({ released: false });
    expect(claim).not.toHaveBeenCalled();
  });

  it("R-REL-2: invalid clause IDs and over-limit settings fail closed with a named refusal", async () => {
    const state = withAllPasses(GOLD_LOAN);
    const clause = GOLD_LOAN.clauses![0];
    const badClauses: Clause[][] = [
      [{ ...clause, factId: "insurance" as Clause["factId"] }],
      [{ ...clause, factId: "unlisted" as Clause["factId"] }],
      [clause, clause],
      Array.from({ length: 5 }, () => clause),
    ];
    const claim = vi.spyOn(getStore(), "setIfAbsent");
    for (const clauses of badClauses) {
      expect(await release(signState({ ...state, loan: { ...state.loan, clauses } }))).toEqual({
        released: false, reason: "loan fact configuration is invalid", ledgerHead: null,
      });
    }
    expect(claim).not.toHaveBeenCalled();
  });

  function postWith(token: string, extra: Record<string, unknown>) {
    return POST(new Request("http://localhost/api/release", { method: "POST", body: JSON.stringify({ token, ...extra }) }));
  }

  it("R-LOAD-16: a reworded clause is held back from the check and blocks release", async () => {
    expect(boundLoan(GOLD_LOAN).clauses).toHaveLength(1);
    const clause = GOLD_LOAN.clauses![0];
    const reworded: Loan = { ...GOLD_LOAN, clauses: [{ ...clause, askEn: `${clause.askEn} Now.` }] };
    expect(boundLoan(reworded).clauses).toEqual([]);
    const token = signState(withAllPasses(GOLD_LOAN));
    LOANS[GOLD_LOAN.id] = reworded;
    const body = await (await post(token)).json().finally(() => { LOANS[GOLD_LOAN.id] = GOLD_LOAN; });
    expect(body).toMatchObject({ released: false, reason: "clause awaiting compliance approval: can_lose" });
  });

  it("R-LOAD-17: the payout account is bound at signing and a later change refuses release", async () => {
    const state = withAllPasses(SEED_LOAN);
    expect(state.loan.payoutAccount).toBe("XXXX-XX-0417");
    const token = signState(state);
    expect(await (await postWith(token, { payoutAccount: "XXXX-XX-9999" })).json()).toMatchObject({
      released: false, reason: "payout account differs from the one bound at signing",
    });
    await getStore().set(payoutKey(SEED_LOAN.id), "XXXX-XX-9999");
    expect(await release(token)).toMatchObject({ released: false, reason: "payout account changed after the check started" });
    expect(await release(signState({ ...state, loan: { ...state.loan, payoutAccount: undefined } }))).toMatchObject({
      released: false, reason: "no payout account was bound at signing",
    });
  });

  it("R-LOAD-18: signed terms are compared with the confirmed document at release", async () => {
    const state = withAllPasses(SEED_LOAN);
    const token = signState(state);
    const id = "0f0e0d0c-0b0a-4908-8706-050403020100";
    const figures = exampleFigures();
    await getStore().set(`${draftKey(id)}:reviewed`, JSON.stringify({ figures: { ...figures, instalment: 900, weeks: 50 } }));
    expect(await (await postWith(token, { documentId: id })).json()).toMatchObject({
      released: false, reason: "loan terms differ at release: instalment, weeks",
    });
    expect(await (await postWith(token, { documentId: "nope" })).json()).toMatchObject({ reason: "document id is not valid" });
    const other = "1f0e0d0c-0b0a-4908-8706-050403020100";
    await getStore().set(`${draftKey(other)}:reviewed`, JSON.stringify({ figures }));
    expect(await (await postWith(token, { documentId: other })).json()).toMatchObject({ released: true });
    const drifted = signState({ ...state, id: "drift", loan: { ...state.loan, fee: 900 } });
    expect(await release(drifted)).toMatchObject({ released: false, reason: "loan terms differ at release: fee" });
  });
});
