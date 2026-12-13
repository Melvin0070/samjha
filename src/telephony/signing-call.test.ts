import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { memoryStore, type Store } from "@/app/api/_lib/store";
import { verifyLedger } from "@/core/ledger";
import { SEED_LOAN } from "@/core/loan";
import { sampleId } from "@/core/samples";
import { signingSample } from "@/core/signing-samples";
import { FACT_ORDER, LANGS, type Lang } from "@/core/types";
import { Call, type CallLog } from "./call";
import { lineClip } from "./clips";
import { NOTICE_LINE } from "./notice";
import type { PlivoRequest } from "./outbound";
import { callPlan, callView, linkCall, placeCall, reviseAndRing, type PlaceDeps } from "./place";
import type { CallerMove, SimResult } from "./sim";

let simulateCall: typeof import("./sim").simulateCall;

beforeAll(async () => {
  vi.stubEnv("MOCK", "1");
  vi.resetModules();
  ({ simulateCall } = await import("./sim"));
});

afterAll(() => {
  vi.unstubAllEnvs();
});

// Made-up numbers in the shape of Indian ones; nobody's phone.
const DEMO = `+91${"7".repeat(8)}12`;
const FROM = `+9180${"1".repeat(8)}`;
const HEAD = "ab".repeat(32);
const START_MS = Date.parse("2026-12-13T04:00:00.000Z");
const WHOLE_CALL_TIMEOUT_MS = 30_000;
const REVISED_CASH = SEED_LOAN.principal - SEED_LOAN.fee;
const EXPLAIN_KEY = "2";
const NO_ANSWER_AFTER_MS = 76_000;
// Past the "exactly right" and the hold at the start of a line, well inside the question.
const TALK_OVER_AFTER_MS = 3500;

const sixRight = (lang: Lang): CallerMove[] => FACT_ORDER.map((fact) => ({ do: "answer", sample: sampleId(fact, lang, "correct") }));
const refuse = (lang: Lang): CallerMove => ({ do: "answer", sample: signingSample(lang, "consent").id });
const newAmount = (lang: Lang): CallerMove => ({ do: "answer", sample: signingSample(lang, "recheck").id });
const said = (out: SimResult) => out.log.filter((e): e is Extract<CallLog, { type: "said" }> => e.type === "said");

function setup() {
  const sent: PlivoRequest[] = [];
  let refs = 0;
  let nowMs = START_MS;
  const store: Store = memoryStore(() => nowMs);
  const deps: PlaceDeps = {
    store,
    nowMs: () => nowMs,
    newRef: () => `ref-00000${(refs += 1)}`,
    publicUrl: "https://tel.example",
    carrier: { authId: "MA-test", authToken: "sk-test", from: FROM },
    demoPhone: DEMO,
    send: (request) => {
      sent.push(request);
      return Promise.resolve(true);
    },
  };
  return { deps, sent, later: (ms: number) => (nowMs += ms), now: () => nowMs };
}

/** A call asked for in the app, answered, and run to its end by the scripted caller. */
async function answered(deps: PlaceDeps, ref: string, callId: string, lang: Lang, moves: CallerMove[]): Promise<SimResult> {
  await linkCall(deps.store, ref, callId);
  const plan = await callPlan(deps.store, callId);
  return simulateCall({ lang, moves, callId, store: deps.store, plan: plan ?? undefined });
}

describe("the signing check on a call", () => {
  it("R-TEL-30: a signing call plays branch contact instructions while Redis is unavailable", async () => {
    const store = memoryStore();
    const line = { play: vi.fn(), clear: vi.fn(), hangup: vi.fn() };
    const bookCallback = vi.fn().mockRejectedValue(new Error("store unavailable"));
    const call = new Call({
      callId: "signing-store-failure", lang: "hi", line, store, clip: lineClip,
      plan: async () => ({ flow: "signing" }), now: () => new Date(START_MS).toISOString(),
      newId: () => "session-store-failure", bookCallback,
    });
    await call.start();
    vi.spyOn(store, "set").mockRejectedValue(new Error("store unavailable"));
    call.key("0");
    await call.idle();

    expect(bookCallback).toHaveBeenCalledTimes(2);
    expect(line.play).toHaveBeenCalledTimes(2);
    expect(line.play.mock.lastCall?.[0]).toEqual(lineClip("hi", "callback_unavailable"));
    expect(line.hangup).not.toHaveBeenCalled();
    call.played(line.play.mock.lastCall?.[1]);
    await call.idle();
    expect(line.hangup).toHaveBeenCalledOnce();
  });

  it("R-TEL-30: a stale repeat failure cannot play a callback promise after an unconfirmed request", async () => {
    const store = memoryStore();
    const line = { play: vi.fn(), clear: vi.fn(), hangup: vi.fn() };
    const bookCallback = vi.fn().mockRejectedValue(new Error("store unavailable"));
    const call = new Call({
      callId: "signing-repeat-failure", lang: "hi", line, store, clip: lineClip,
      plan: async () => ({ flow: "signing" }), now: () => new Date(START_MS).toISOString(),
      newId: () => "session-repeat-failure", bookCallback,
    });
    await call.start();
    const repeatStarted = Promise.withResolvers<void>();
    const repeatWrite = Promise.withResolvers<void>();
    vi.spyOn(store, "set").mockImplementationOnce(() => {
      repeatStarted.resolve();
      return repeatWrite.promise;
    });
    call.key("1");
    await repeatStarted.promise;
    call.key("0");
    repeatWrite.reject(new Error("the repeat write failed"));
    await call.idle();
    await call.idle();

    expect(bookCallback).toHaveBeenCalledTimes(2);
    expect(line.play).toHaveBeenCalledTimes(2);
    expect(line.play.mock.lastCall?.[0]).toEqual(lineClip("hi", "callback_unavailable"));
    call.played(line.play.mock.lastCall?.[1]);
    await call.idle();
    expect(line.hangup).toHaveBeenCalledOnce();
  });

  it.each(LANGS)("R-TEL-22: after the six terms a call in %s asks who chose the insurance, and her refusal holds the loan", async (lang) => {
    const out = await simulateCall({ lang, moves: [...sixRight(lang), refuse(lang)], plan: { flow: "signing" } });
    const lines = said(out);
    // One notice, the call's own: the signing notice is not said a second time.
    expect(lines[0].lines).toEqual([NOTICE_LINE, "greeting", `explain.${FACT_ORDER[0]}`, `ask.${FACT_ORDER[0]}`]);
    expect(lines.at(-2)?.lines).toEqual(["pass", "dynamic"]);
    expect(lines.at(-1)).toMatchObject({ lines: ["dynamic"], closing: true });
    // Every line was a recording of the server's own words; nothing was put in its place.
    expect(lines.some((line) => line.fallback)).toBe(false);
    expect(out.record?.outcome).toBe("changed");
    expect(out.record?.session.signing).toMatchObject({ insurance: "not_chosen", quotedPremium: SEED_LOAN.insurancePremium });
    expect(out.record?.session.facts.every((fact) => fact.status === "passed")).toBe(true);
    expect(verifyLedger(out.record?.session.ledger ?? [])).toBe(true);
    expect(out.log.at(-1)).toEqual({ type: "ended", reason: "finished", outcome: "changed" });
    expect(out.hungUp).toBe(true);
  }, WHOLE_CALL_TIMEOUT_MS);

  it("R-TEL-22, R-TEL-12: at the insurance question the explain key says the question again, not the last term", async () => {
    const out = await simulateCall({ lang: "hi", moves: [...sixRight("hi"), { do: "key", digit: EXPLAIN_KEY }, refuse("hi")], plan: { flow: "signing" } });
    const lines = said(out).map((line) => line.lines);
    expect(lines.at(-2)).toEqual(["dynamic"]);
    expect(lines.flat().filter((id) => id === `explain.${FACT_ORDER.at(-1)}`)).toHaveLength(1);
    expect(out.record?.outcome).toBe("changed");
  }, WHOLE_CALL_TIMEOUT_MS);

  it("R-TEL-22: a refusal spoken over the question is not recorded; the question is asked again and then her answer is taken", async () => {
    const early: CallerMove = { do: "interrupt", sample: signingSample("hi", "consent").id, afterMs: TALK_OVER_AFTER_MS };
    const out = await simulateCall({ lang: "hi", moves: [...sixRight("hi"), early, refuse("hi")], plan: { flow: "signing" } });
    const choices = out.log.filter((e): e is Extract<CallLog, { type: "heard" }> => e.type === "heard").slice(FACT_ORDER.length);
    expect(choices.map((h) => [h.overSamjha, h.counted, h.choice])).toEqual([
      [true, false, undefined],
      [false, true, "not_chosen"],
    ]);
    expect(said(out).at(-2)?.lines).toEqual(["dynamic"]);
    expect(out.record?.session.ledger.filter((turn) => turn.speaker === "borrower")).toHaveLength(FACT_ORDER.length + 1);
    expect(out.record?.outcome).toBe("changed");
  }, WHOLE_CALL_TIMEOUT_MS);

  it("R-TEL-23: when the branch takes the insurance off, the phone rings again and she says the new amount back", async () => {
    const { deps, sent } = setup();
    const first = await placeCall(deps, { sessionId: "session-1", lang: "hi", ledgerHead: HEAD, flow: "signing" });
    if (!first.ok) throw new Error(first.error);
    const refusal = await answered(deps, first.ref, "call-one", "hi", [...sixRight("hi"), refuse("hi")]);
    expect(refusal.record?.outcome).toBe("changed");
    expect(await callView(deps.store, first.ref, START_MS)).toMatchObject({ state: "changed", insurance: "not_chosen", canRevise: true });

    // Another check may not revise this one.
    expect(await reviseAndRing(deps, { sessionId: "session-2", ref: first.ref })).toMatchObject({ ok: false, status: 404 });
    const again = await reviseAndRing(deps, { sessionId: "session-1", ref: first.ref });
    if (!again.ok) throw new Error(again.error);
    expect(sent).toHaveLength(2);
    // One revision for one refusal.
    expect(await reviseAndRing(deps, { sessionId: "session-1", ref: first.ref })).toMatchObject({ ok: false, status: 409 });
    expect(await callView(deps.store, first.ref, START_MS)).toMatchObject({ canRevise: false });

    const recheck = await answered(deps, again.ref, "call-two", "hi", [{ do: "key", digit: EXPLAIN_KEY }, newAmount("hi")]);
    const lines = said(recheck);
    expect(lines[0]).toMatchObject({ lines: [NOTICE_LINE, "dynamic", "ask.cash_in_hand"], fallback: false });
    // The recorded explanation names the amount before the insurance came off: it is never played for the revised loan.
    expect(lines[1]).toMatchObject({ lines: ["dynamic", "ask.cash_in_hand"], fallback: false });
    expect(lines.flatMap((line) => line.lines)).not.toContain("explain.cash_in_hand");
    expect(recheck.record?.outcome).toBe("passed");
    const session = recheck.record?.session;
    expect(session?.id).toBe(refusal.record?.session.id);
    expect(session?.loan).toMatchObject({ insurancePremium: 0, cashInHand: REVISED_CASH });
    expect(session?.signing).toMatchObject({ insurance: "removed", revision: 1 });
    expect(verifyLedger(session?.ledger ?? [])).toBe(true);
    expect(await callView(deps.store, again.ref, START_MS)).toMatchObject({ state: "passed", insurance: "removed", canRevise: false });
  }, WHOLE_CALL_TIMEOUT_MS);

  it("R-TEL-23: a call with no refused insurance cannot be revised, and a call the carrier would not take leaves the refusal open", async () => {
    const { deps } = setup();
    const plain = await placeCall(deps, { sessionId: "session-1", lang: "hi", ledgerHead: HEAD });
    if (!plain.ok) throw new Error(plain.error);
    await answered(deps, plain.ref, "call-plain", "hi", sixRight("hi"));
    expect(await reviseAndRing(deps, { sessionId: "session-1", ref: plain.ref })).toMatchObject({ ok: false, status: 409 });

    const signing = await placeCall(deps, { sessionId: "session-3", lang: "hi", ledgerHead: HEAD, flow: "signing" });
    if (!signing.ok) throw new Error(signing.error);
    await answered(deps, signing.ref, "call-three", "hi", [...sixRight("hi"), refuse("hi")]);
    const deaf = { ...deps, send: () => Promise.resolve(false) };
    expect(await reviseAndRing(deaf, { sessionId: "session-3", ref: signing.ref })).toMatchObject({ ok: false, status: 502 });
    expect(await callView(deps.store, signing.ref, START_MS)).toMatchObject({ canRevise: true });
  }, WHOLE_CALL_TIMEOUT_MS);

  it("R-TEL-23: the insurance cannot be taken off while the first call is still speaking, and a second ring nobody answered can be asked for again", async () => {
    const { deps, sent, later, now } = setup();
    const first = await placeCall(deps, { sessionId: "session-4", lang: "hi", ledgerHead: HEAD, flow: "signing" });
    if (!first.ok) throw new Error(first.error);
    const refusal = await answered(deps, first.ref, "call-four", "hi", [...sixRight("hi"), refuse("hi")]);
    // The record as it stands while the closing line is still being said.
    await deps.store.set("call:call-four", JSON.stringify({ ...refusal.record, endReason: null }));
    expect(await callView(deps.store, first.ref, now())).toMatchObject({ state: "on", endReason: null, canRevise: false });
    expect(await reviseAndRing(deps, { sessionId: "session-4", ref: first.ref })).toMatchObject({ ok: false, status: 409 });
    await deps.store.set("call:call-four", JSON.stringify(refusal.record));
    expect(await callView(deps.store, first.ref, now())).toMatchObject({ state: "changed", endReason: "finished", canRevise: true });

    const rung = await reviseAndRing(deps, { sessionId: "session-4", ref: first.ref });
    expect(rung.ok).toBe(true);
    if (!rung.ok) throw new Error(rung.error);
    expect(await callView(deps.store, first.ref, now())).toMatchObject({ canRevise: false });
    later(NO_ANSWER_AFTER_MS);
    expect(await callView(deps.store, first.ref, now())).toMatchObject({ canRevise: true });
    const again = await reviseAndRing(deps, { sessionId: "session-4", ref: first.ref });
    if (!again.ok) throw new Error(again.error);
    expect(sent).toHaveLength(3);
    expect(await linkCall(deps.store, rung.ref, "late-call")).toBe(false);
    expect(await callPlan(deps.store, "late-call", rung.ref)).toBeNull();
    const recheck = await answered(deps, again.ref, "call-five", "hi", [newAmount("hi")]);
    expect(recheck.record?.session.loan.cashInHand).toBe(REVISED_CASH);
  }, WHOLE_CALL_TIMEOUT_MS);

  it("R-TEL-23: a revised call whose stored opening is gone works the terms out again, and never opens on the old amount", async () => {
    const { deps } = setup();
    const first = await placeCall(deps, { sessionId: "session-5", lang: "hi", ledgerHead: HEAD, flow: "signing" });
    if (!first.ok) throw new Error(first.error);
    await answered(deps, first.ref, "call-six", "hi", [...sixRight("hi"), refuse("hi")]);
    const again = await reviseAndRing(deps, { sessionId: "session-5", ref: first.ref });
    if (!again.ok) throw new Error(again.error);
    await deps.store.del(`call:open:${again.ref}`);
    const recheck = await answered(deps, again.ref, "call-seven", "hi", [newAmount("hi")]);
    expect(said(recheck)[0].lines).toEqual([NOTICE_LINE, "dynamic", "ask.cash_in_hand"]);
    expect(recheck.record?.outcome).toBe("passed");

    // With the first call's record gone too there is nothing true to say: the call ends without a word.
    const third = await placeCall(deps, { sessionId: "session-5", lang: "hi", ledgerHead: HEAD, flow: "signing", revises: "ref-that-is-gone" });
    if (!third.ok) throw new Error(third.error);
    const silent = await answered(deps, third.ref, "call-eight", "hi", [newAmount("hi")]);
    expect(said(silent)).toHaveLength(0);
    expect(silent.hungUp).toBe(true);
    expect(silent.record).toMatchObject({ outcome: "not_finished", endReason: "no_answer_possible" });
  }, WHOLE_CALL_TIMEOUT_MS);

  it("R-TEL-22: a choice lost under the line again and again ends with a person, not a call that never ends", async () => {
    const early: CallerMove = { do: "interrupt", sample: signingSample("hi", "consent").id, afterMs: TALK_OVER_AFTER_MS };
    const out = await simulateCall({ lang: "hi", moves: [...sixRight("hi"), early, early, early, early, early], plan: { flow: "signing" } });
    expect(said(out).at(-1)).toMatchObject({ lines: ["branch_review"], closing: true });
    expect(out.record?.outcome).toBe("not_finished");
    expect(out.record?.session.signing?.insurance).toBe("pending");
  }, WHOLE_CALL_TIMEOUT_MS);
});
