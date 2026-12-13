import { checkFacts, inCadence } from "./check-facts";
import { conceptsFor, isEcho, matchesTarget, NUMERIC_CONCEPT } from "./grader";
import { MAX_DISAMBIGUATIONS } from "./guard";
import { appendTurn } from "./ledger";
import { loanProblem } from "./loan-validation";
import { asksAmount, needEnglish, needTags, needText, readAmountChoice, type NeedLine } from "./need";
import { signingLine } from "./signing-lines";
import { decideChoice, readChoice, type ChoiceResult, type ReadBack } from "./signing-policy";
import {
  agreed,
  FIRST_WHATIF_WEEKS,
  PROBE_AFTER,
  readCost,
  readWhatIf,
  readWhy,
  readWhyNot,
  type ReasonReading,
  understandingEnglish,
  type UnderstandingLine,
  understandingText,
} from "./understanding";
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
  type FactId,
  type FactProgress,
  type Lang,
  type Loan,
  type SayItem,
  type SessionState,
  type SigningProgress,
  type StatedNeed,
  type StepResult,
  type Turn,
  type Verdict,
} from "./types";

export const MAX_FAILURES = 3;
const MAX_UNCOUNTED_ATTEMPTS = 8;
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
export const OFFICER_NOTE_REASON = "Reason not shown: pass to a person who does not sell";
/** Explanations given before an unclear reason is noted for a person (R-FACT-11). */
const MAX_EXPLANATIONS = 2;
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

/** R-FACT-6, R-FACT-8: in the signing check the penalty is asked as a case to work out, not a line to repeat. */
export function isWhatIf(state: SessionState): boolean {
  const signing = state.signing;
  return signing?.understanding === true && signing.phase === "terms" && signing.probe === undefined && state.facts[state.factIndex]?.factId === "penalty" &&
    state.facts[state.factIndex]?.status === "pending";
}

function whatIfWeeks(state: SessionState): number {
  return FIRST_WHATIF_WEEKS + currentProgress(state).failures;
}

function understand(state: SessionState, line: UnderstandingLine, n?: number): Emit {
  return { item: { kind: "dynamic", text: inCadence(understandingText(state.lang, state.loan, line, n), state.loan) },
    textEn: inCadence(understandingEnglish(state.loan, line, n), state.loan) };
}

function introduce(state: SessionState, factId: FactId): Emit[] {
  if (factId === "penalty" && state.signing?.understanding && state.signing.phase === "terms") {
    return [fixed("explain.penalty"), understand(state, "whatIf", FIRST_WHATIF_WEEKS)];
  }
  return [fixed(`explain.${factId}`), fixed(`ask.${factId}`)];
}

/** `understanding` adds the questions of R-FACT-8 to a signing check; channels turn it on once their clips exist. */
export function createSession(loan: Loan, lang: Lang, id: string, ts: string, flow?: "signing", understanding = false, need?: StatedNeed): StepResult {
  const order = checkFacts(loan);
  const first = order[0] as FactId;
  const facts: FactProgress[] = order.map((factId) => ({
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
    ...(flow === "signing" && {
      signing: { phase: "terms", insurance: loan.insurancePremium > 0 ? "pending" : "not_offered",
        quotedPremium: loan.insurancePremium, attempts: 0, revision: 0, ...(understanding && { understanding: true }) },
      demo: true,
    }),
    ledger: [],
  };
  const opening = [fixed("greeting")];
  if (flow === "signing") opening.unshift(signingPrompt(base, "notice", "Automated voice. Illustrative check, not a real loan. You can stop and ask for a person."));
  if (flow === "signing" && need) {
    const tags = needTags(need);
    const asking = asksAmount(loan, need);
    base.need = { ...need, tags, amountChoice: asking ? "asking" : "not_asked", tries: 0 };
    // R-NEED-4: told once, never a block.
    if (tags.includes("other_user") || tags.includes("other_repayer")) opening.push(needLine(base, "youOwe"));
    if (asking) {
      opening.push(needLine(base, "amountChoice"));
      return { state: logSamjha(base, opening, null, ts), say: opening.map((e) => e.item), officerNote: null };
    }
  }
  const greeting = logSamjha(base, opening, null, ts);
  const intro = introduce(base, first);
  const state = logSamjha(greeting, intro, first, ts);
  return { state, say: [...opening, ...intro].map((e) => e.item), officerNote: null };
}

function needLine(state: SessionState, line: NeedLine): Emit {
  return { item: { kind: "dynamic", text: needText(state.lang, state.loan, line, state.need ?? null) }, textEn: needEnglish(state.loan, line, state.need ?? null) };
}

/** Unclear answers to the amount question before a person takes over. */
const MAX_AMOUNT_TRIES = 3;

/**
 * R-NEED-2: the sanctioned amount is more than she said she needs. Every recogniser
 * must hear the same choice. The lower figure ends the check as changed (P-OUT-2).
 */
function amountAnswer(state: SessionState, event: AnswerEvent): StepResult {
  const need = state.need;
  if (!need) throw new Error("No amount question is open");
  const ledger = appendTurn(state.ledger, {
    ts: event.ts, speaker: "borrower", lang: state.lang, factId: null, textOrig: event.transcript, textEn: event.textEn,
    verdict: null, channel: event.channel,
    ...(event.sources && event.sources.length > 1 && { sources: event.sources }),
  });
  const recorded: SessionState = { ...state, ledger, demo: state.demo === true || !HER_VOICE.includes(event.channel) };
  const readings = [event.transcript, ...(event.sources ?? []).map((s) => s.text)].map((t) => readAmountChoice(t, state.loan, need));
  const coached = event.coaching !== null || event.grade.deterministic.coachingCue;
  const choice = coached || readings.some((r) => r !== readings[0]) ? "unclear" : readings[0];
  const finish = (next: SessionState, emits: Emit[], officerNote: string | null = null): StepResult => ({
    state: logSamjha(next, emits, null, event.ts), say: emits.map((e) => e.item), officerNote,
  });
  if (choice === "lower") {
    const next: SessionState = { ...recorded, status: "changed", need: { ...need, amountChoice: "lower" } };
    return finish(next, [needLine(next, "amountLower")]);
  }
  if (choice === "sanctioned") {
    const next: SessionState = { ...recorded, need: { ...need, amountChoice: "sanctioned" } };
    const first = currentProgress(next).factId;
    return { state: logSamjha(logSamjha(next, [needLine(next, "amountSanctioned")], null, event.ts), introduce(next, first), first, event.ts),
      say: [needLine(next, "amountSanctioned"), ...introduce(next, first)].map((e) => e.item), officerNote: null };
  }
  const tries = need.tries + 1;
  const next: SessionState = { ...recorded, need: { ...need, tries } };
  if (tries >= MAX_AMOUNT_TRIES) {
    return finish({ ...next, status: "branch_review", reviewReason: "No clear choice of amount" }, [fixed("branch_review")], OFFICER_NOTE_BRANCH_REVIEW);
  }
  return finish(next, [needLine(next, "amountChoiceAgain")]);
}

function signingPrompt(state: SessionState, line: Parameters<typeof signingLine>[2], textEn: string): Emit {
  return { item: signingLine(state.lang, state.loan, line), textEn };
}

function consentQuestion(state: SessionState): Emit {
  return signingPrompt(state, "consent", `₹${state.loan.insurancePremium} will be deducted. Tell us in your own words who decided to take this insurance and what you want.`);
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
  if (state.signing?.probe) return probeQuestion(state);
  if (isWhatIf(state)) return understand(state, "whatIf", whatIfWeeks(state));
  const progress = currentProgress(state);
  return fixed(askLineId(progress.factId, owedFor(progress)));
}

function onPass(state: SessionState): Outcome {
  const progress = currentProgress(state);
  const passed = withFact(state, { status: "passed", conceptsPassed: [...conceptsFor(progress.factId)] });
  const cleared = { ...passed, pendingReadback: null, noiseStreak: 0, disambiguations: 0 };
  const passLine: Emit = { ...fixed("pass"), factId: progress.factId };
  if (cleared.signing?.phase === "recheck") {
    return {
      state: { ...cleared, status: "passed" },
      emits: [passLine, signingPrompt(cleared, "ready", "The revised demonstration is complete. No real payment will occur.")],
      officerNote: null,
      factId: null,
    };
  }
  const kind = cleared.signing?.understanding ? PROBE_AFTER[progress.factId] : undefined;
  if (kind && cleared.signing) {
    const probing = { ...cleared, signing: { ...cleared.signing, probe: { kind, explained: 0, tries: 0 } } };
    return { state: probing, emits: [passLine, probeQuestion(probing)], officerNote: null, factId: progress.factId };
  }
  return advance(cleared, [passLine]);
}

/** Moves on from a settled fact: the next fact, the insurance choice, or the end. */
function advance(cleared: SessionState, leading: Emit[]): Outcome {
  const nextIndex = cleared.factIndex + 1;
  const next = cleared.facts[nextIndex]?.factId;
  if (!next) {
    if (cleared.signing?.insurance === "pending") {
      return {
        state: { ...cleared, signing: { ...cleared.signing, phase: "consent" } },
        emits: [...leading, consentQuestion(cleared)],
        officerNote: null,
        factId: null,
      };
    }
    const completion = cleared.signing
      ? signingPrompt(cleared, "ready", "The demonstration is complete. No real payment will occur.")
      : fixed("all_passed");
    return {
      state: { ...cleared, status: "passed" },
      emits: [...leading, completion],
      officerNote: null,
      factId: null,
    };
  }
  const moved = { ...cleared, factIndex: nextIndex };
  return {
    state: moved,
    emits: [...leading, ...introduce(moved, next)],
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
  if (isWhatIf(state)) {
    // R-FACT-10: the mistake picks the explanation, then a different case is asked.
    const reading = readWhatIf(event.transcript, state.loan, whatIfWeeks(state));
    const failed = withFact(cleared, { failures });
    return {
      state: failed,
      emits: [understand(failed, reading === "per_week" ? "whatIfPerWeek" : "whatIfAgain"), understand(failed, "whatIf", whatIfWeeks(failed))],
      officerNote: null,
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
      emits: introduce(state, factId),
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

const DECLINED_LEDGER: Record<Lang, string> = {
  hi: "उधारकर्ता ने लोन लेने से मना किया।",
  bho: "उधार लेवे वाली लोन लेवे से मना कइली।",
  mai: "उधार लेनिहार लोन लेबासँ मना कएलहुँ।",
};
const CHOICE_VERDICTS: Record<ChoiceResult, Verdict | null> = {
  chosen: "pass", not_chosen: null, declined: null, coached: "void", unclear: "question", confirm: "readback",
  repeat: "question", disambiguate: "disambiguate", noise: "noise",
};

function signingAnswer(state: SessionState, event: AnswerEvent, choice: ChoiceResult): StepResult {
  const signing = state.signing;
  if (!signing) throw new Error("Signing state is required");
  const statedDecline = choice === "declined";
  const ledger = appendTurn(state.ledger, {
    ts: event.ts, speaker: "borrower", lang: state.lang, factId: null,
    textOrig: statedDecline ? DECLINED_LEDGER[state.lang] : event.transcript,
    textEn: statedDecline ? "Borrower declined the loan." : event.textEn,
    verdict: CHOICE_VERDICTS[choice], channel: event.channel,
    ...(!statedDecline && event.sources && event.sources.length > 1 && { sources: event.sources }),
  });
  const next: SessionState = { ...state, ledger, pendingReadback: null, demo: true };
  const finish = (result: SessionState, emits: Emit[], officerNote: string | null = null): StepResult => ({
    state: logSamjha(result, emits, null, event.ts), say: emits.map(e => e.item), officerNote,
  });
  if (statedDecline) {
    return finish({ ...next, status: "declined" }, [signingPrompt(next, "declined", "You declined the loan. We will stop here.")]);
  }
  if ((choice === "chosen" || choice === "not_chosen") && signing.understanding) {
    // Her choice is settled; before the outcome she is asked why, and her words are kept ungraded.
    const asking: SessionState = { ...next, signing: { ...signing, insurance: choice, probe: { kind: "insurance_why", explained: 0, tries: 0 } } };
    return finish(asking, [probeQuestion(asking)]);
  }
  if (choice === "chosen") {
    return finish({ ...next, status: "passed", signing: { ...signing, insurance: "chosen" } },
      [signingPrompt(next, "chosen", "You chose the insurance yourself. The demonstration is complete; no real payment will occur.")]);
  }
  if (choice === "not_chosen") {
    return finish({ ...next, status: "changed", signing: { ...signing, insurance: "not_chosen" } },
      [signingPrompt(next, "changed", "You did not choose the insurance. The demo loan is locked until the branch issues new terms.")]);
  }
  if (choice === "confirm") {
    const refused = readChoice(event.transcript) === "not_chosen";
    return finish(next, [signingPrompt(next, refused ? "confirmRefused" : "confirmChosen",
      refused ? "You said you did not choose the insurance. Is that right? Say yes or no." : "You said you chose the insurance yourself. Is that right? Say yes or no.")]);
  }
  const attempts = signing.attempts + (choice === "unclear" ? 1 : 0);
  const flagged = choice === "coached";
  if (flagged) next.coachingFlags = [...next.coachingFlags, {
    seq: ledger.length - 1, factId: "insurance", evidence: event.coaching ?? "Prompted insurance choice in the transcript",
  }];
  next.signing = { ...signing, attempts };
  const uncounted = ledger.filter(t => t.speaker === "borrower" && t.factId === null).length;
  if (attempts >= MAX_FAILURES || uncounted >= MAX_UNCOUNTED_ATTEMPTS || ledger.length >= MAX_LEDGER_TURNS) {
    return finish({ ...next, status: "branch_review", reviewReason: "No usable insurance choice; branch review required." },
      [signingPrompt(next, "review", "Could not record an insurance choice. Please ask the branch.")], OFFICER_NOTE_BRANCH_REVIEW);
  }
  const prefix = flagged ? [fixed("only_you")] : [];
  return finish(next, [...prefix, consentQuestion(next)], flagged ? OFFICER_NOTE_COACHING : null);
}

function probeQuestion(state: SessionState): Emit {
  const probe = state.signing?.probe;
  if (!probe) throw new Error("No understanding question is open");
  const again = probe.explained > 0;
  switch (probe.kind) {
    case "why":
      return understand(state, again ? "whyCase" : "why");
    case "why_not":
      return understand(state, again ? "whyNotCase" : "whyNot");
    case "cost":
      return understand(state, again ? "costAgain" : "cost");
    default:
      return understand(state, state.signing?.insurance === "chosen" ? "insuranceWhyChosen" : "insuranceWhyNot");
  }
}

/** R-FACT-10: the explanation answers the mistake she made. */
function explanationFor(kind: "why" | "why_not" | "cost", reading: ReasonReading): UnderstandingLine | null {
  if (kind === "why") return reading === "full_amount" ? "whyFull" : "whyAgain";
  if (kind === "why_not") return reading === "would_pay" ? "whyNotPay" : "whyNotAgain";
  return null;
}

function readProbe(kind: "why" | "why_not" | "cost", text: string, loan: Loan, otherCase: boolean): ReasonReading {
  if (kind === "why") return readWhy(text, loan, otherCase);
  if (kind === "why_not") return readWhyNot(text, loan);
  return readCost(text, loan) === "shown" ? "shown" : "unclear";
}

function uncountedLead(coached: boolean, echo: boolean): string {
  if (coached) return "only_you";
  return echo ? "own_words" : "speak_up";
}

function allSamjhaLines(state: SessionState): string[] {
  return state.ledger.filter((t) => t.speaker === "samjha").map((t) => t.textOrig);
}

/**
 * R-FACT-8..11: an answer to an understanding question. The readers are fixed
 * rules; an echo of any of Samjha's lines, a bare yes or no, or a figure with no
 * reason is not a reason. Not shown after two explanations is noted for a person
 * and the check goes on; it never fails her or locks the loan.
 */
function probeAnswer(state: SessionState, event: AnswerEvent): StepResult {
  const signing = state.signing;
  const probe = signing?.probe;
  if (!signing || !probe) throw new Error("No understanding question is open");
  const factId = probe.kind === "insurance_why" ? "insurance" : currentProgress(state).factId;
  const ledger = appendTurn(state.ledger, {
    ts: event.ts, speaker: "borrower", lang: state.lang, factId, textOrig: event.transcript, textEn: event.textEn,
    verdict: null, channel: event.channel,
    ...(event.sources && event.sources.length > 1 && { sources: event.sources }),
  });
  const recorded: SessionState = { ...state, ledger, pendingReadback: null, demo: state.demo === true || !HER_VOICE.includes(event.channel) };
  const finish = (outcome: Outcome): StepResult => ({
    state: logSamjha(outcome.state, outcome.emits, outcome.factId, event.ts), say: outcome.emits.map((e) => e.item), officerNote: outcome.officerNote,
  });
  const withProbe = (patch: Partial<NonNullable<SigningProgress["probe"]>>): SessionState =>
    ({ ...recorded, signing: { ...signing, probe: { ...probe, ...patch } } });
  const coached = event.coaching !== null || event.grade.deterministic.coachingCue;
  const echo = isEcho(event.transcript, allSamjhaLines(state));
  const silent = event.grade.verdict === "noise" || event.grade.verdict === "disambiguate" || event.transcript.trim() === "";
  const tries = probe.tries + 1;
  const closeProbe = (s: SessionState): SessionState => ({ ...s, signing: { ...(s.signing ?? signing), probe: undefined } });
  if (probe.kind === "insurance_why") {
    if ((coached || echo || silent) && tries < MAX_FAILURES) {
      const again = withProbe({ tries });
      return finish({ state: again, emits: [fixed(uncountedLead(coached, echo)), probeQuestion(again)], officerNote: coached ? OFFICER_NOTE_COACHING : null, factId: null });
    }
    const kept = coached || echo || silent ? "" : event.transcript;
    const done = closeProbe({ ...recorded, signing: { ...signing, insuranceReason: kept } });
    if (signing.insurance === "chosen") {
      return finish({ state: { ...done, status: "passed" }, officerNote: null, factId: null,
        emits: [signingPrompt(done, "chosen", "You chose the insurance yourself. The demonstration is complete; no real payment will occur.")] });
    }
    return finish({ state: { ...done, status: "changed" }, officerNote: null, factId: null,
      emits: [signingPrompt(done, "changed", "You did not choose the insurance. The demo loan is locked until the branch issues new terms.")] });
  }
  const kind = probe.kind;
  if ((coached || echo || silent) && tries < MAX_UNCOUNTED_ATTEMPTS) {
    const again = withProbe({ tries });
    return finish({ state: again, emits: [fixed(uncountedLead(coached, echo)), probeQuestion(again)], officerNote: coached ? OFFICER_NOTE_COACHING : null, factId });
  }
  const otherCase = probe.explained > 0;
  const texts = [event.transcript, ...(event.sources ?? []).map((s) => s.text)];
  const reading = coached || echo || silent ? "unclear" : agreed(texts.map((t) => readProbe(kind, t, state.loan, otherCase)), "shown");
  if (reading === "shown") {
    return finish(advance(closeProbe(recorded), [fixed("pass")]));
  }
  if (probe.explained >= MAX_EXPLANATIONS || tries >= MAX_UNCOUNTED_ATTEMPTS) {
    const noted = closeProbe({ ...recorded, signing: { ...signing, notShown: [...(signing.notShown ?? []), kind] } });
    const outcome = advance(noted, [understand(noted, "noted")]);
    return finish({ ...outcome, officerNote: OFFICER_NOTE_REASON });
  }
  const again = withProbe({ tries, explained: probe.explained + 1 });
  const explanation = explanationFor(kind, reading);
  const emits = explanation ? [understand(again, explanation), probeQuestion(again)] : [probeQuestion(again)];
  return finish({ state: again, emits, officerNote: null, factId });
}

/** Accept an explicit branch action, never invent new terms from the borrower's words. */
export function reviseSigningLoan(state: SessionState, ts: string): StepResult | null {
  const signing = state.signing;
  if (state.status !== "changed" || signing?.insurance !== "not_chosen" || signing.quotedPremium <= 0 ||
    state.loan.insurancePremium !== signing.quotedPremium || state.facts.length !== checkFacts(state.loan).length ||
    !state.facts.every(f => f.status === "passed")) return null;
  const revision = signing.revision + 1;
  const loan = { ...state.loan, id: `${state.loan.id}-r${revision}`, insurancePremium: 0,
    cashInHand: state.loan.principal - state.loan.fee };
  if (loanProblem(loan) !== null) return null;
  const next: SessionState = {
    ...state, loan, status: "active", factIndex: 0, pendingReadback: null, noiseStreak: 0, disambiguations: 0, reviewReason: null,
    facts: state.facts.map(f => f.factId === "cash_in_hand" ? { ...f, status: "pending", failures: 0, conceptsPassed: [] } : f),
    signing: { ...signing, phase: "recheck", insurance: "removed", revision },
    ledger: appendTurn(state.ledger, {
      ts, speaker: "system", lang: state.lang, factId: null, verdict: null,
      textOrig: signingLine(state.lang, loan, "cash").text,
      textEn: `Branch removed insurance of ₹${signing.quotedPremium}; terms revision ${revision}. Cash in hand is ₹${loan.cashInHand}.`,
    }),
  };
  // R-FACT-5: the new cost is told, not asked.
  const emits = [signingPrompt(next, "cash", `The branch removed the insurance deduction. You now receive ₹${loan.cashInHand}.`),
    ...(signing.understanding ? [understand(next, "costAfter")] : []), fixed("ask.cash_in_hand")];
  return { state: logSamjha(next, emits, "cash_in_hand", ts), say: emits.map(e => e.item), officerNote: null };
}

/** R-FAIL-13 on a signing check, R-FAIL-14 on the older six-term check. */
function tooManyUncounted(state: SessionState, factId: FactId): boolean {
  let attempts = 0;
  for (let i = state.ledger.length - 1; i >= 0; i -= 1) {
    const turn = state.ledger[i];
    if (turn.speaker !== "borrower") continue;
    if (turn.factId !== factId || turn.verdict === "pass") break;
    if (turn.verdict !== null && turn.verdict !== "fail") attempts += 1;
    if (attempts >= MAX_UNCOUNTED_ATTEMPTS) return true;
  }
  return false;
}

/** The choice Samjha read back for her yes, when her last answer was one (R-CONSENT-12). */
function pendingReadBack(state: SessionState): ReadBack | null {
  const last = state.ledger.findLast((turn) => turn.speaker === "borrower");
  if (last?.factId !== null || last.verdict !== "readback") return null;
  const reading = readChoice(last.textOrig);
  return reading === "chosen" || reading === "not_chosen" ? reading : null;
}

const FIGURE_VERDICTS: ReadonlySet<Verdict> = new Set(["pass", "fail", "partial", "readback"]);

/** R-FACT-6, R-FACT-11: the what-if is graded on her figure by the parser alone; a wrong figure is a miss. */
function whatIfVerdict(state: SessionState, event: AnswerEvent, verdict: Verdict): Verdict {
  if (!isWhatIf(state) || !FIGURE_VERDICTS.has(verdict)) return verdict;
  const weeks = whatIfWeeks(state);
  const texts = [event.transcript, ...(event.sources ?? []).map((s) => s.text)];
  return agreed(texts.map((t) => readWhatIf(t, state.loan, weeks)), "right") === "right" ? "pass" : "fail";
}

/** Pure reducer for one borrower answer (R-VOICE-3, R-VOICE-6, R-FAIL-*). */
export function step(state: SessionState, event: AnswerEvent): StepResult {
  if (state.status !== "active") {
    return { state, say: [], officerNote: null };
  }
  if (state.need?.amountChoice === "asking") return amountAnswer(state, event);
  const { factId } = currentProgress(state);
  if (event.grade.deterministic.factId !== factId) {
    throw new Error(`Grade is for "${event.grade.deterministic.factId}" but the session is on "${factId}"`);
  }
  const echo = isEchoAttempt(state, event);
  if (state.signing) {
    const choice = decideChoice(event, state.signing.phase === "consent" ? pendingReadBack(state) : null);
    if (choice === "declined" && !echo) return signingAnswer(state, event, choice);
    if (state.signing.probe) return probeAnswer(state, event);
    if (state.signing.phase === "consent") return signingAnswer(state, event, echo && choice !== "coached" ? "noise" : choice);
  }
  const verdict = echo ? "noise" : whatIfVerdict(state, event, effectiveVerdict(state, event));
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
