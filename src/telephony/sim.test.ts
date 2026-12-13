import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { memoryStore } from "@/app/api/_lib/store";
import { forbiddenSpeech } from "@/core/forbidden-speech";
import { boundLoan } from "@/app/api/_lib/record-lender";
import { SEED_LOAN } from "@/core/loan";
import { sampleId } from "@/core/samples";
import { FACT_ORDER, LANGS, type FactId, type Lang } from "@/core/types";
import { understandingText } from "@/core/understanding";
import type { CallLog } from "./call";
import { lineClip, signingClip } from "./clips";
import { NOTICE_LINE, NOTICE_TEXT } from "./notice";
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

const right = (fact: FactId, lang: Lang = "hi"): CallerMove => ({ do: "answer", sample: sampleId(fact, lang, "correct") });
const wrong = (fact: FactId): CallerMove => ({ do: "answer", sample: sampleId(fact, "hi", "wrong") });
const allRight = (lang: Lang = "hi"): CallerMove[] => FACT_ORDER.map((fact) => right(fact, lang));

const heard = (out: SimResult) => out.log.filter((e): e is Extract<CallLog, { type: "heard" }> => e.type === "heard");
const said = (out: SimResult) => out.log.filter((e): e is Extract<CallLog, { type: "said" }> => e.type === "said");
const passedFacts = (out: SimResult) => out.record?.session.facts.filter((f) => f.status === "passed").map((f) => f.factId) ?? [];

// A whole call is minutes of audio through the detector; a slow CI machine needs more than the default.
const WHOLE_CALL_TIMEOUT_MS = 30_000;
const FIRST = FACT_ORDER[0];
const SAMPLES_PER_MS = 8;
const NOTICE_MS = (lineClip("hi", NOTICE_LINE)?.length ?? 0) / SAMPLES_PER_MS;
const AFTER_NOTICE_MS = NOTICE_MS + 2000;
const SECOND = FACT_ORDER[1];

describe("a simulated call (R-TEL-18)", () => {
  it("R-TEL-32: the first why question survives both phone keys and a dropped stream", async () => {
    const store = memoryStore();
    const callId = "why-reconnect";
    const lang = "hi";
    const prompt = understandingText(lang, SEED_LOAN, "why");
    const audio = signingClip(lang, prompt);
    const clips: Uint8Array[] = [];
    const first = await simulateCall({ lang, store, callId, plan: { flow: "signing" },
      moves: [right(FIRST), { do: "key", digit: "1" }, { do: "key", digit: "2" }, { do: "drop", afterMs: 250 }],
      onClip: (_, clip) => clips.push(clip),
    });
    expect(first.record?.session.signing?.probe?.kind).toBe("why");
    expect(first.record?.session.factIndex).toBe(0);
    expect(first.record?.lastSay.at(-1)).toEqual({ kind: "dynamic", text: prompt });
    if (!audio) throw new Error("Missing why question clip");
    expect(clips.filter((clip) => Buffer.from(clip).equals(audio))).toHaveLength(2);
    const resumedClips: Uint8Array[] = [];
    const resumed = await simulateCall({ lang, store, callId,
      moves: [{ do: "drop", afterMs: 250 }], onClip: (_, clip) => resumedClips.push(clip),
    });
    expect(resumed.record?.streams).toBe(2);
    expect(resumed.record?.session.signing?.probe?.kind).toBe("why");
    expect(resumedClips).toEqual([audio]);
  }, WHOLE_CALL_TIMEOUT_MS);

  it.each(LANGS)("R-TEL-7, R-TEL-18: she says all six terms back by voice alone in %s, with no keys", async (lang) => {
    const out = await simulateCall({ lang, moves: allRight(lang) });
    expect(heard(out).map((h) => h.verdict), lang).toEqual(FACT_ORDER.map(() => "pass"));
    expect(out.record?.outcome, lang).toBe("passed");
    expect(out.record?.session.ledger.filter((t) => t.speaker === "borrower").every((t) => t.channel === "sample")).toBe(true);
    expect(out.log.at(-1)).toEqual({ type: "ended", reason: "finished", outcome: "passed" });
    expect(out.hungUp).toBe(true);
  }, WHOLE_CALL_TIMEOUT_MS);

  it.each(LANGS)("R-TEL-16: a call in %s opens with the notice, in words the guard allows, and she cannot talk over it", async (lang) => {
    expect(forbiddenSpeech(NOTICE_TEXT[lang])).toBeNull();
    const talkOver: CallerMove = { do: "interrupt", sample: sampleId(FIRST, lang, "correct"), afterMs: 2000 };
    const out = await simulateCall({ lang, moves: [talkOver, { do: "hangup", afterMs: 500 }], maxMs: 60_000 });
    expect(said(out)[0].lines).toEqual([NOTICE_LINE, "greeting", `explain.${FIRST}`, `ask.${FIRST}`]);
    expect(out.played[0].cleared).toBe(false);
    // What she said under the notice is not an answer; only the silence after the question is heard.
    expect(heard(out).map((h) => h.verdict)).toEqual(["noise"]);
    expect(out.record?.session.loan).toEqual(boundLoan(SEED_LOAN));
  });

  it("R-TEL-8: every line on the call is a committed clip, and a second explanation falls back to the recorded one", async () => {
    const out = await simulateCall({ lang: "hi", moves: [wrong(FIRST), ...allRight()] });
    expect(heard(out)[0].verdict).toBe("fail");
    const second = said(out)[1];
    expect(second.fallback).toBe(true);
    expect(second.lines).toEqual(["dynamic"]);
    expect(out.played[1].ms).toBeGreaterThan(5000);
    expect(out.played.every((p) => p.ms > 0)).toBe(true);
    expect(out.record?.outcome).toBe("passed");
    expect(out.record?.session.facts[0].failures).toBe(1);
  });

  it("R-TEL-9: she can interrupt, and Samjha stops within 300 ms of her first sound", async () => {
    const afterMs = AFTER_NOTICE_MS;
    const out = await simulateCall({ lang: "hi", moves: [{ do: "interrupt", sample: sampleId(FIRST, "hi", "correct"), afterMs }, ...allRight().slice(1)] });
    const first = out.played[0];
    expect(first.cleared).toBe(true);
    expect((first.clearedAfterMs ?? 0) - afterMs).toBeLessThanOrEqual(300);
    expect(heard(out)[0]).toMatchObject({ verdict: "pass", overSamjha: true });
    expect(out.record?.outcome).toBe("passed");
  });

  it("R-TEL-10: a wrong answer spoken over Samjha is not held against her; the question is asked again", async () => {
    const out = await simulateCall({ lang: "hi", moves: [{ do: "interrupt", sample: sampleId(FIRST, "hi", "wrong"), afterMs: AFTER_NOTICE_MS }, ...allRight()] });
    expect(heard(out)[0]).toMatchObject({ verdict: "fail", overSamjha: true, counted: false });
    expect(said(out)[1].lines).toEqual([`explain.${FIRST}`, `ask.${FIRST}`]);
    expect(out.record?.session.facts[0].failures).toBe(0);
    expect(out.record?.outcome).toBe("passed");
  });

  it("R-TEL-9, R-TEL-10: a short sound over the line neither stops the line nor is graded", async () => {
    const cough: CallerMove = { do: "cough", sample: sampleId(FIRST, "hi", "wrong"), afterMs: 3000, forMs: 140 };
    const out = await simulateCall({ lang: "hi", moves: [{ ...cough, sample: sampleId(FIRST, "hi", "correct") }, ...allRight().slice(1)] });
    expect(out.played[0].cleared).toBe(false);
    expect(heard(out)).toHaveLength(FACT_ORDER.length);
    expect(heard(out)[0]).toMatchObject({ verdict: "pass", overSamjha: false });
  });

  it("R-TEL-11: a silence is asked again and not counted; she can still pass", async () => {
    const out = await simulateCall({ lang: "hi", moves: [{ do: "silent" }, ...allRight()] });
    expect(heard(out)[0]).toMatchObject({ verdict: "noise", heard: "" });
    expect(said(out)[1].lines).toEqual(["speak_up"]);
    expect(out.record?.session.facts[0].failures).toBe(0);
    expect(out.record?.outcome).toBe("passed");
  });

  it("R-TEL-11: after three silences in a row it says a person will come, ends the call and records why", async () => {
    const out = await simulateCall({ lang: "hi", moves: [right(FIRST), { do: "silent" }, { do: "silent" }, { do: "silent" }] });
    expect(said(out).at(-1)).toMatchObject({ lines: ["branch_review"], closing: true });
    expect(out.log.at(-1)).toEqual({ type: "ended", reason: "silence", outcome: "not_finished" });
    expect(out.hungUp).toBe(true);
    expect(passedFacts(out)).toEqual([FIRST]);
  });

  it("R-TEL-12: a key repeats the question or the explanation and never passes a term", async () => {
    const out = await simulateCall({ lang: "hi", moves: [{ do: "key", digit: "1" }, { do: "key", digit: "2" }, { do: "key", digit: "9" }] , maxMs: 120_000 });
    expect(said(out).map((s) => s.lines)).toEqual([
      [NOTICE_LINE, "greeting", `explain.${FIRST}`, `ask.${FIRST}`],
      [`explain.${FIRST}`, `ask.${FIRST}`],
      [`explain.${FIRST}`, `ask.${FIRST}`],
      ["speak_up"],
      ["come_closer"],
      ["branch_review"],
    ]);
    expect(passedFacts(out)).toEqual([]);
    expect(heard(out).every((h) => h.verdict === "noise")).toBe(true);
  });

  it("R-TEL-12: the zero key asks for a person and ends the call unfinished", async () => {
    const out = await simulateCall({ lang: "hi", moves: [right(FIRST), { do: "key", digit: "0" }] });
    expect(said(out).at(-1)).toMatchObject({ lines: ["branch_review"], closing: true });
    expect(out.log.at(-1)).toEqual({ type: "ended", reason: "asked_for_person", outcome: "not_finished" });
    expect(passedFacts(out)).toEqual([FIRST]);
  });

  it("R-TEL-17: when she hangs up the record is sealed not finished, with what she passed left as it stands", async () => {
    const out = await simulateCall({ lang: "hi", moves: [right(FIRST), right(SECOND), { do: "hangup", afterMs: 1500 }] });
    expect(out.log.at(-1)).toEqual({ type: "ended", reason: "hung_up", outcome: "not_finished" });
    expect(out.record).toMatchObject({ outcome: "not_finished", endReason: "hung_up" });
    expect(passedFacts(out)).toEqual([FIRST, SECOND]);
    expect(out.record?.session.status).toBe("active");
  });

  it("R-TEL-13: when the stream drops, a new stream goes on at the same question and asks nothing twice", async () => {
    const store = memoryStore();
    const before = await simulateCall({ lang: "hi", store, callId: "c1", moves: [right(FIRST), { do: "drop", afterMs: 4000 }] });
    expect(before.record).toMatchObject({ outcome: "active", endReason: null, streams: 1 });
    const after = await simulateCall({ lang: "hi", store, callId: "c1", moves: allRight().slice(1) });
    expect(after.log[0]).toEqual({ type: "resumed", factIndex: 1 });
    expect(said(before)[0].lines[0]).toBe(NOTICE_LINE);
    // R-TEL-16: the notice is the call's first words, not each stream's.
    expect(said(after)[0].lines).toEqual(["pass", `explain.${SECOND}`, `ask.${SECOND}`]);
    expect(heard(after).map((h) => h.factId)).toEqual(FACT_ORDER.slice(1));
    expect(after.record).toMatchObject({ outcome: "passed", streams: 2 });
  });

  it("R-TEL-13: a stream that opens for a call already sealed says nothing and hangs up", async () => {
    const store = memoryStore();
    await simulateCall({ lang: "hi", store, callId: "c2", moves: [{ do: "hangup", afterMs: 500 }] });
    const again = await simulateCall({ lang: "hi", store, callId: "c2", moves: allRight() });
    expect(again.played).toEqual([]);
    expect(again.hungUp).toBe(true);
    expect(again.record?.outcome).toBe("not_finished");
  });

  it("R-TEL-13: a stream that drops during the closing line comes back to say it and end, not to ask again", async () => {
    const store = memoryStore();
    const before = await simulateCall({ lang: "hi", store, callId: "c3", moves: [right(FIRST), { do: "key", digit: "0" }, { do: "drop", afterMs: 500 }] });
    expect(before.record).toMatchObject({ outcome: "active", closing: true, pendingEnd: "asked_for_person" });
    const after = await simulateCall({ lang: "hi", store, callId: "c3", moves: allRight() });
    expect(said(after).map((s) => s.lines)).toEqual([["branch_review"]]);
    expect(heard(after)).toEqual([]);
    expect(after.log.at(-1)).toEqual({ type: "ended", reason: "asked_for_person", outcome: "not_finished" });
  });

  it("R-TEL-18: a recogniser that fails once is asked again; the call goes on", async () => {
    const { gradeTurn } = await import("@/app/api/_lib/turn-engine");
    let failed = false;
    const out = await simulateCall({
      lang: "hi",
      moves: [right(FIRST), ...allRight()],
      gradeTurn: (state, answer) => {
        if (!failed) {
          failed = true;
          return Promise.resolve({ ok: false, error: "speech recognition failed", status: 502, layer: "asr" });
        }
        return gradeTurn(state, answer);
      },
    });
    expect(said(out)[1].lines).toEqual(said(out)[0].lines.slice(1));
    expect(out.record?.outcome).toBe("passed");
  });

  it("R-TEL-18: when the judge cannot hear at all, the call says a person will come instead of going quiet", async () => {
    const out = await simulateCall({
      lang: "hi",
      moves: [right(FIRST)],
      gradeTurn: () => Promise.resolve({ ok: false, error: "key not set", status: 503, layer: "asr" }),
    });
    expect(said(out).at(-1)).toMatchObject({ lines: ["branch_review"], closing: true });
    expect(out.log.at(-1)).toEqual({ type: "ended", reason: "no_answer_possible", outcome: "not_finished" });
    expect(passedFacts(out)).toEqual([]);
  });
});
