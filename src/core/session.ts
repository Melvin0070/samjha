import { conceptsFor, isEcho, matchesTarget, NUMERIC_CONCEPT } from "./grader";
import { MAX_DISAMBIGUATIONS } from "./guard";
import { appendTurn } from "./ledger";
import {
  answerFromRecord,
  answerFromRecordEnglish,
  askLineId,
  cannedReexplain,
  cannedReexplainEnglish,
  lineEnglish,
  lineTextFor,
  readbackEnglish,
  readbackText,
} from "./script";
import {
  HER_VOICE,
  type AnswerEvent,
  FACT_ORDER,
  type FactId,
  type FactProgress,
  type Lang,
  type Loan,
  type SayItem,
  type SessionState,
  type StepResult,
  type Turn,
  type Verdict,
} from "./types";

export const MAX_FAILURES = 3;
const MAX_UNCOUNTED_SIGNING_ATTEMPTS = 8;
export const NOISE_ALERT_STREAK = 3;
/**
 * Silence, questions and "say it again" are not counted as failures, so
 * nothing else bounds how long a check can run. A clean check is about 30
 * turns in the record and a hard one about 70.
 */
export const MAX_LEDGER_TURNS = 100;
export const OFFICER_NOTE_MOVE_AWAY = "Move away from group";
export const OFFICER_NOTE_BRANCH_REVIEW = "Needs branch review";
export const OFFICER_NOTE_UNCLEAR = "Recognisers keep disagreeing: move away from group";
export const OFFICER_NOTE_COACHING = "Coaching detected: attempt voided and flagged";
const DEFAULT_COACHING_EVIDENCE = "Prompting words from a second speaker in the transcript";

/** Text Samjha speaks for a SayItem; `reexplain` resolves to the canned variant. */
export function sayItemText(item: SayItem, state: SessionState): string {
  switch (item.kind) {
    case "fixed":
      return lineTextFor(state.lang, item.lineId, state.loan);
    case "reexplain":
      return cannedReexplain(item.factId, state.lang, item.attempt, item.owed, state.loan);
    case "readback":
      return readbackText(state.lang, item.value);
    case "dynamic":
      return item.text;
    default:
      throw new Error("Unknown SayItem kind");
  }
}

/** English gloss for the bilingual transcript. */
export function sayItemEnglish(item: SayItem, state: SessionState): string {
  switch (item.kind) {
    case "fixed":
      return lineEnglish(item.lineId, state.loan);
    case "reexplain":
      return cannedReexplainEnglish(item.factId, item.attempt, item.owed);
    case "readback":
      return readbackEnglish(item.value);
    case "dynamic":
      return "";
    default:
      throw new Error("Unknown SayItem kind");
  }
}

interface Emit {
  item: SayItem;
  textEn?: string;
  /** Logged under this fact instead of the outcome's (the "pass" line belongs to the fact that passed). */
  factId?: FactId;
}

const fixed = (lineId: string): Emit => ({ item: { kind: "fixed", lineId } });

function logSamjha(state: SessionState, emits: Emit[], factId: FactId | null, ts: string): SessionState {
  let ledger = state.ledger;
  for (const e of emits) {
    ledger = appendTurn(ledger, {
      ts,
      speaker: "samjha",
      lang: state.lang,
      factId: e.factId ?? factId,
      textOrig: sayItemText(e.item, state),
      textEn: e.textEn ?? sayItemEnglish(e.item, state),
      verdict: null,
    });
  }
  return { ...state, ledger };
}

function introduce(factId: FactId): Emit[] {
  return [fixed(`explain.${factId}`), fixed(`ask.${factId}`)];
}

export function createSession(loan: Loan, lang: Lang, id: string, ts: string): StepResult {
  const first = FACT_ORDER[0] as FactId;
  const facts: FactProgress[] = FACT_ORDER.map((factId) => ({
    factId,
    status: "pending",
    failures: 0,
    conceptsPassed: [],
  }));
  const base: SessionState = {
    id,
    loan,
    lang,
    status: "active",
    factIndex: 0,
    facts,
    pendingReadback: null,
    noiseStreak: 0,
    coachingFlags: [],
    reviewReason: null,
    ledger: [],
  };
  const greeting = logSamjha(base, [fixed("greeting")], null, ts);
  const intro = introduce(first);
  const state = logSamjha(greeting, intro, first, ts);
  return { state, say: [fixed("greeting").item, ...intro.map((e) => e.item)], officerNote: null };
}

interface Outcome {
  state: SessionState;
  emits: Emit[];
  officerNote: string | null;
  /** Fact the emitted lines belong to (the next one after a pass). */
  factId: FactId | null;
}

function withFact(state: SessionState, patch: Partial<FactProgress>): SessionState {
  const facts = state.facts.map((f, i) => (i === state.factIndex ? { ...f, ...patch } : f));
  return { ...state, facts };
}

function currentProgress(state: SessionState): FactProgress {
  const progress = state.facts[state.factIndex];
  if (!progress) {
    throw new Error(`Session ${state.id} has no fact at index ${state.factIndex}`);
  }
  return progress;
}

function owedFor(progress: FactProgress): string[] {
  return conceptsFor(progress.factId).filter((c) => !progress.conceptsPassed.includes(c));
}

function reAsk(state: SessionState): Emit {
  const progress = currentProgress(state);
  return fixed(askLineId(progress.factId, owedFor(progress)));
}

function onPass(state: SessionState): Outcome {
  const progress = currentProgress(state);
  const passed = withFact(state, { status: "passed", conceptsPassed: [...conceptsFor(progress.factId)] });
  const nextIndex = state.factIndex + 1;
  const next = FACT_ORDER[nextIndex];
  const cleared = { ...passed, pendingReadback: null, noiseStreak: 0, disambiguations: 0 };
  const passLine: Emit = { ...fixed("pass"), factId: progress.factId };
  if (!next) {
    return {
      state: { ...cleared, status: "passed" },
      emits: [passLine, fixed("all_passed")],
      officerNote: null,
      factId: null,
    };
  }
  return {
    state: { ...cleared, factIndex: nextIndex },
    emits: [passLine, ...introduce(next)],
    officerNote: null,
    factId: next,
  };
}

function reexplainEmit(factId: FactId, attempt: number, owed: string[], spoken: string | undefined): Emit {
  if (spoken) {
    return { item: { kind: "dynamic", text: spoken }, textEn: cannedReexplainEnglish(factId, attempt, owed) };
  }
  return { item: { kind: "reexplain", factId, attempt, owed: [...owed] } };
}

function onFail(state: SessionState, event: AnswerEvent): Outcome {
  const progress = currentProgress(state);
  const failures = progress.failures + 1;
  const cleared = { ...state, pendingReadback: null, noiseStreak: 0 };
  if (failures >= MAX_FAILURES) {
    const reason = `${MAX_FAILURES} failed attempts on "${progress.factId}". Last answer: "${event.transcript}" (${event.grade.reason})`;
    return {
      state: { ...withFact(cleared, { failures, status: "failed" }), status: "branch_review", reviewReason: reason },
      emits: [fixed("branch_review")],
      officerNote: OFFICER_NOTE_BRANCH_REVIEW,
      factId: progress.factId,
    };
  }
  const owed = event.grade.owed.length > 0 ? event.grade.owed : owedFor(progress);
  // A half she took back is owed again; a fail never adds a pass.
  const conceptsPassed = progress.conceptsPassed.filter((c) => !owed.includes(c));
  return {
    state: withFact(cleared, { failures, conceptsPassed }),
    emits: [reexplainEmit(progress.factId, failures, owed, event.reexplainText)],
    officerNote: null,
    factId: progress.factId,
  };
}

function onPartial(state: SessionState, event: AnswerEvent): Outcome {
  const progress = currentProgress(state);
  const owed = event.grade.owed;
  const conceptsPassed = conceptsFor(progress.factId).filter((c) => !owed.includes(c));
  const next = withFact({ ...state, pendingReadback: null, noiseStreak: 0 }, { conceptsPassed });
  return { state: next, emits: [reAsk(next)], officerNote: null, factId: progress.factId };
}

function readbackValue(state: SessionState, event: AnswerEvent): number | null {
  const { factId } = currentProgress(state);
  const det = event.grade.deterministic;
  const heard = det.numbers.length > 0 ? det.numbers : event.grade.meaning.extractedNumbers;
  const own = heard.find((n) => matchesTarget(n, factId, state.loan, det.approx));
  return own ?? heard[0] ?? null;
}

function onReadback(state: SessionState, event: AnswerEvent): Outcome {
  const value = readbackValue(state, event);
  const { factId } = currentProgress(state);
  if (value === null) {
    // A readback with no number heard is not possible to speak; treat as a plain re-ask.
    return { state, emits: [reAsk(state)], officerNote: null, factId };
  }
  // Anything the grade no longer lists as owed was said plainly beside the figure being
  // read back (the day beside a guessed amount), so it is kept now and not asked again.
  const numeric = NUMERIC_CONCEPT[factId];
  const kept = conceptsFor(factId).filter((c) => c !== numeric && !event.grade.owed.includes(c));
  const progress = currentProgress(state);
  const conceptsPassed = [...new Set([...progress.conceptsPassed, ...kept])];
  return {
    state: withFact({ ...state, pendingReadback: value, noiseStreak: 0 }, { conceptsPassed }),
    emits: [{ item: { kind: "readback", value } }],
    officerNote: null,
    factId,
  };
}

/**
 * R-GUARD-3: not a failure. She is asked to say it again; neither reading is
 * spoken back, so the question cannot give her the answer.
 */
function onDisambiguate(state: SessionState): Outcome {
  const { factId } = currentProgress(state);
  const disambiguations = (state.disambiguations ?? 0) + 1;
  return {
    // The read-back stays pending: "say it again" is about the same question, so her repeated
    // "हाँ" must still be heard as the answer to it, not as a bare yes.
    state: { ...state, noiseStreak: 0, disambiguations },
    emits: [fixed("say_again")],
    officerNote: disambiguations > MAX_DISAMBIGUATIONS ? OFFICER_NOTE_UNCLEAR : null,
    factId,
  };
}

function onVoid(state: SessionState, event: AnswerEvent, borrowerSeq: number): Outcome {
  const { factId } = currentProgress(state);
  const flag = { seq: borrowerSeq, factId, evidence: event.coaching ?? DEFAULT_COACHING_EVIDENCE };
  // The fact is asked afresh, so a read-back from before no longer has a question behind it.
  const next = { ...state, pendingReadback: null, coachingFlags: [...state.coachingFlags, flag] };
  return { state: next, emits: [fixed("only_you"), reAsk(next)], officerNote: OFFICER_NOTE_COACHING, factId };
}

function onNoise(state: SessionState): Outcome {
  const noiseStreak = state.noiseStreak + 1;
  const lineId = noiseStreak % 2 === 1 ? "speak_up" : "come_closer";
  return {
    state: { ...state, noiseStreak },
    emits: [fixed(lineId)],
    officerNote: noiseStreak >= NOISE_ALERT_STREAK ? OFFICER_NOTE_MOVE_AWAY : null,
    factId: currentProgress(state).factId,
  };
}

function onQuestion(state: SessionState, event: AnswerEvent): Outcome {
  if (event.grade.deterministic.intent === "repeat") {
    const factId = currentProgress(state).factId;
    return {
      state: { ...state, noiseStreak: 0, pendingReadback: null },
      emits: introduce(factId),
      officerNote: null,
      factId,
    };
  }
  const text = answerFromRecord(event.transcript, state.loan, state.lang);
  const textEn = answerFromRecordEnglish(event.transcript, state.loan);
  return {
    // The fact is asked afresh after the answer, so a later bare "ठीक है" cannot confirm an old read-back (R-GRADE-7).
    state: { ...state, noiseStreak: 0, pendingReadback: null },
    emits: [{ item: { kind: "dynamic", text }, textEn }, fixed("ask_again"), reAsk(state)],
    officerNote: null,
    factId: currentProgress(state).factId,
  };
}

/** Defence in depth: a "haan" may only pass if the number it confirms is the loan's figure. */
function confirmsWrongNumber(state: SessionState, event: AnswerEvent): boolean {
  const pending = state.pendingReadback;
  const { verdict, deterministic } = event.grade;
  const confirming = pending !== null && deterministic.intent === "yes" && (verdict === "pass" || verdict === "partial");
  // Same tolerance as the figure that was read back; see resolveReadback.
  return confirming && !matchesTarget(pending, deterministic.factId, state.loan, true);
}

function effectiveVerdict(state: SessionState, event: AnswerEvent): Verdict {
  if (event.coaching !== null) {
    return "void";
  }
  return confirmsWrongNumber(state, event) ? "fail" : event.grade.verdict;
}

function dispatch(state: SessionState, event: AnswerEvent, verdict: Verdict, borrowerSeq: number): Outcome {
  switch (verdict) {
    case "pass":
      return onPass(state);
    case "fail":
      return onFail(state, event);
    case "partial":
      return onPartial(state, event);
    case "readback":
      return onReadback(state, event);
    case "void":
      return onVoid(state, event, borrowerSeq);
    case "noise":
      return onNoise(state);
    case "question":
      return onQuestion(state, event);
    case "disambiguate":
      return onDisambiguate(state);
    default:
      throw new Error(`Unknown verdict ${verdict}`);
  }
}

/** Samjha's lines since her last turn: what the phone speaker could have echoed back. */
function recentSamjhaLines(state: SessionState): string[] {
  const lines: string[] = [];
  for (let i = state.ledger.length - 1; i >= 0; i--) {
    const turn = state.ledger[i];
    if (!turn || turn.speaker === "borrower") {
      break;
    }
    if (turn.speaker === "samjha") {
      lines.push(turn.textOrig);
    }
  }
  return lines;
}

function isEchoAttempt(state: SessionState, event: AnswerEvent): boolean {
  if (event.coaching !== null) {
    return false;
  }
  return event.grade.deterministic.echo === true || isEcho(event.transcript, recentSamjhaLines(state));
}

/**
 * An echo of Samjha's own words is not counted; ask her to say it her way.
 * It is the phone hearing itself as often as her parroting, so it counts
 * towards the same "move away" note as noise does (R-FAIL-2).
 */
function onEcho(state: SessionState): Outcome {
  const noiseStreak = state.noiseStreak + 1;
  const next = { ...state, noiseStreak, pendingReadback: null };
  return {
    state: next,
    emits: [fixed("own_words"), reAsk(next)],
    officerNote: noiseStreak >= NOISE_ALERT_STREAK ? OFFICER_NOTE_MOVE_AWAY : null,
    factId: currentProgress(state).factId,
  };
}

function tooManyUncounted(state: SessionState, factId: FactId): boolean {
  if (!state.signing) return false;
  let attempts = 0;
  for (let i = state.ledger.length - 1; i >= 0; i -= 1) {
    const turn = state.ledger[i];
    if (turn.speaker !== "borrower") continue;
    if (turn.factId !== factId || turn.verdict === "pass") break;
    if (turn.verdict !== null && turn.verdict !== "fail") attempts += 1;
    if (attempts >= MAX_UNCOUNTED_SIGNING_ATTEMPTS) return true;
  }
  return false;
}

/** Pure reducer for one borrower answer (R-VOICE-3, R-VOICE-6, R-FAIL-*). */
export function step(state: SessionState, event: AnswerEvent): StepResult {
  if (state.status !== "active") {
    return { state, say: [], officerNote: null };
  }
  const { factId } = currentProgress(state);
  if (event.grade.deterministic.factId !== factId) {
    throw new Error(`Grade is for "${event.grade.deterministic.factId}" but the session is on "${factId}"`);
  }
  const echo = isEchoAttempt(state, event);
  const verdict = echo ? "noise" : effectiveVerdict(state, event);
  const ledger: Turn[] = appendTurn(state.ledger, {
    ts: event.ts,
    speaker: "borrower",
    lang: state.lang,
    factId,
    textOrig: event.transcript,
    textEn: event.textEn,
    verdict,
    channel: event.channel,
    ...(event.sources && event.sources.length > 1 ? { sources: event.sources } : {}),
  });
  const borrowerSeq = ledger.length - 1;
  const recorded: SessionState = { ...state, ledger, demo: state.demo === true || !HER_VOICE.includes(event.channel) };
  const outcome = echo ? onEcho(recorded) : dispatch(recorded, event, verdict, borrowerSeq);
  // R-GUARD-3 counts disagreements in a row: any other outcome starts the count again.
  const settled = verdict === "disambiguate" && !echo ? outcome.state : { ...outcome.state, disambiguations: 0 };
  const bounded = settled.status === "active" && tooManyUncounted(settled, factId);
  const logging = outcome.emits;
  if (settled.status === "active" && (bounded || settled.ledger.length + logging.length >= MAX_LEDGER_TURNS)) {
    const closing = [fixed("branch_review")];
    const stopped: SessionState = {
      ...settled,
      status: "branch_review",
      reviewReason: bounded ? `No usable answer on "${factId}"` : `No result after ${MAX_LEDGER_TURNS} turns on "${outcome.factId}"`,
    };
    return {
      state: logSamjha(stopped, closing, outcome.factId, event.ts),
      say: closing.map((e) => e.item),
      officerNote: OFFICER_NOTE_BRANCH_REVIEW,
    };
  }
  const logged = logSamjha(settled, logging, outcome.factId, event.ts);
  return { state: logged, say: logging.map((e) => e.item), officerNote: outcome.officerNote };
}
