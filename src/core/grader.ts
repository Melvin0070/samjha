import {
  ALTERNATION_WORDS,
  APPROX_RE,
  CLEARED_RE,
  COACHING_CUE_RE,
  DAY_RES,
  DEATH_RE,
  DONT_KNOW_RE,
  INJECTION_RES,
  INSURER_PAYS_RE,
  LEFTOVER_LETTERS_RE,
  NEG_PAY_RE,
  NO_WORDS_RE,
  PAY_NEG_RE,
  QUESTION_MARK_RE,
  QUESTION_RE,
  TRAILING_CHECK_RE,
  YES_WORDS_RE,
} from "./grader-patterns";
import { SEED_LOAN } from "./loan";
import { type NumberSpan, parseNumbersDetailed } from "./numbers";
import type {
  DeterministicGrade,
  FactId,
  FactProgress,
  GradeResult,
  Intent,
  Loan,
  MeaningGrade,
  Verdict,
  Weekday,
} from "./types";

export const CONCEPTS: Readonly<Record<FactId, readonly string[]>> = {
  cash_in_hand: ["amount"],
  instalment: ["amount", "day"],
  weeks: ["count"],
  total: ["amount"],
  insurance: ["death_clears_loan"],
  penalty: ["amount"],
};

/** The concept graded by number, if the fact has one. */
export const NUMERIC_CONCEPT: Readonly<Record<FactId, string | null>> = {
  cash_in_hand: "amount",
  instalment: "amount",
  weeks: "count",
  total: "amount",
  insurance: null,
  penalty: "amount",
};

export const MIN_CONFIDENCE = 0.7;
export const MIN_SPEECH_SEC = 0.8;
export const APPROX_TOLERANCE = 0.01;
const RULES_CONFIDENT = 0.9;
const RULES_UNSURE = 0.6;
const BENIGN_NUMBER = 1;
/**
 * Reading out this many distinct fact answers at once is reciting, not understanding.
 * Only the facts' own answers count, so explaining how a figure is made
 * ("चालीस हज़ार में से आठ सौ फीस और छह सौ बीमा") is not a dump.
 */
export const FIGURE_DUMP_MIN = 4;

export function conceptsFor(factId: FactId): readonly string[] {
  return CONCEPTS[factId];
}

export function targetFor(factId: FactId, loan: Loan): number | null {
  const targets: Record<FactId, number | null> = {
    cash_in_hand: loan.cashInHand,
    instalment: loan.instalment,
    weeks: loan.weeks,
    total: loan.totalRepayment,
    insurance: null,
    penalty: loan.latePenaltyPerWeek,
  };
  return targets[factId];
}

/** R-GRADE-3: amounts exact, or ±1% when she hedges; week counts always exact. */
export function matchesTarget(value: number, factId: FactId, loan: Loan, approx: boolean): boolean {
  const target = targetFor(factId, loan);
  if (target === null) {
    return false;
  }
  if (approx && factId !== "weeks") {
    return Math.abs(value - target) <= target * APPROX_TOLERANCE;
  }
  return value === target;
}

/** Figures from the loan record that may legitimately appear in any answer. */
function knownFigures(loan: Loan): Set<number> {
  return new Set([
    loan.principal,
    loan.fee,
    loan.insurancePremium,
    loan.cashInHand,
    loan.instalment,
    loan.weeks,
    loan.totalRepayment,
    loan.latePenaltyPerWeek,
    loan.coolingOffDays,
    BENIGN_NUMBER,
  ]);
}

function isFigureDump(numbers: number[], loan: Loan): boolean {
  const figures = new Set<number>();
  for (const f of Object.keys(CONCEPTS) as FactId[]) {
    const target = targetFor(f, loan);
    if (target !== null) {
      figures.add(target);
    }
  }
  return new Set(numbers.filter((n) => figures.has(n))).size >= FIGURE_DUMP_MIN;
}

/** R-GRADE-8: drop text aimed at the grader so only her real content is graded. */
export function stripInjection(transcript: string): { content: string; injection: boolean } {
  let content = transcript;
  let injection = false;
  for (const re of INJECTION_RES) {
    const next = content.replace(re, " ");
    injection = injection || next !== content;
    content = next;
  }
  return { content, injection };
}

function hasAlternationBetween(tokens: string[], a: NumberSpan, b: NumberSpan): boolean {
  return tokens.slice(a.end, b.start).some((t) => ALTERNATION_WORDS.has(t));
}

/** "870 ya 800": two candidate answers for the same thing is not an answer at all. */
function offersAlternatives(spans: NumberSpan[], tokens: string[], factId: FactId, loan: Loan, approx: boolean): boolean {
  const isMatch = spans.map((s) => matchesTarget(s.value, factId, loan, approx));
  for (let i = 1; i < spans.length; i++) {
    const a = spans[i - 1];
    const b = spans[i];
    if (isMatch[i - 1] !== isMatch[i] && a && b && hasAlternationBetween(tokens, a, b)) {
      return true;
    }
  }
  return false;
}

function numericCheck(spans: NumberSpan[], factId: FactId, loan: Loan, approx: boolean): boolean | null {
  if (targetFor(factId, loan) === null) {
    return null;
  }
  return spans.some((s) => matchesTarget(s.value, factId, loan, approx));
}

function dayFound(content: string, tokens: string[], day: Weekday): boolean {
  const mentioned = (Object.keys(DAY_RES) as Weekday[]).filter((d) => DAY_RES[d].test(content));
  if (!mentioned.includes(day)) {
    return false;
  }
  return mentioned.length === 1 || !tokens.some((t) => ALTERNATION_WORDS.has(t));
}

/** R-GRADE-6: she conveys that her death clears the loan, in any wording. */
function insuranceFound(content: string): boolean {
  if (!DEATH_RE.test(content)) {
    return false;
  }
  return (
    CLEARED_RE.test(content) || INSURER_PAYS_RE.test(content) || NEG_PAY_RE.test(content) || PAY_NEG_RE.test(content)
  );
}

function isOnly(content: string, re: RegExp): boolean {
  return !LEFTOVER_LETTERS_RE.test(content.replace(re, " "));
}

function detectIntent(original: string, content: string, anyConcept: boolean, hasNumbers: boolean): Intent {
  if (!LEFTOVER_LETTERS_RE.test(original)) {
    return "empty";
  }
  if (anyConcept || content.trim() === "") {
    return "answer";
  }
  if (QUESTION_MARK_RE.test(content)) {
    return "question";
  }
  if (DONT_KNOW_RE.test(content)) {
    return "dont_know";
  }
  if (isOnly(content, YES_WORDS_RE)) {
    return "yes";
  }
  if (isOnly(content, NO_WORDS_RE)) {
    return "no";
  }
  // "…, sahi hai" is a question only when she is checking a figure; alone it is assent.
  if (QUESTION_RE.test(content) || (hasNumbers && TRAILING_CHECK_RE.test(content))) {
    return "question";
  }
  return "answer";
}

export function gradeDeterministic(factId: FactId, transcript: string, loan: Loan): DeterministicGrade {
  const { content, injection } = stripInjection(transcript);
  const { tokens, numbers: spans } = parseNumbersDetailed(content);
  const approx = APPROX_RE.test(content);
  const numbers = spans.map((s) => s.value);
  const unusable = isFigureDump(numbers, loan) || offersAlternatives(spans, tokens, factId, loan, approx);
  const checked = numericCheck(spans, factId, loan, approx);
  const numericOk = unusable && checked !== null ? false : checked;
  const gradable = unusable ? [] : CONCEPTS[factId];
  const found: string[] = [];
  for (const concept of gradable) {
    const ok =
      (concept === NUMERIC_CONCEPT[factId] && numericOk === true) ||
      (concept === "day" && dayFound(content, tokens, loan.instalmentDay)) ||
      (concept === "death_clears_loan" && insuranceFound(content));
    if (ok) {
      found.push(concept);
    }
  }
  return {
    factId,
    numbers,
    numericOk,
    approx,
    conceptsFound: found,
    conceptsMissing: CONCEPTS[factId].filter((c) => !found.includes(c)),
    intent: detectIntent(transcript, content, found.length > 0, numbers.length > 0),
    coachingCue: COACHING_CUE_RE.test(transcript),
    injection,
  };
}

function hasUnexplainedNumbers(det: DeterministicGrade, loan: Loan): boolean {
  const known = knownFigures(loan);
  return det.numbers.some((n) => !(known.has(n) || matchesTarget(n, det.factId, loan, det.approx)));
}

/** Keyless meaning check: mirrors the deterministic pass with a fixed confidence. */
export function rulesMeaning(det: DeterministicGrade, factId: FactId, loan: Loan): MeaningGrade {
  const answered = det.intent === "answer";
  let confidence = RULES_CONFIDENT;
  if (det.intent === "empty") {
    confidence = 0;
  } else if (answered && det.numericOk === true && hasUnexplainedNumbers(det, loan)) {
    confidence = RULES_UNSURE;
  }
  return {
    meaningCorrect: answered && det.conceptsMissing.length === 0,
    missingConcepts: answered ? [...det.conceptsMissing] : [...CONCEPTS[factId]],
    extractedNumbers: [...det.numbers],
    confidence,
    source: "rules",
  };
}

export interface CombineContext {
  progress: FactProgress;
  pendingReadback: number | null;
  durationSec: number | null;
  /**
   * Loan the confirmed read-back number is graded against. Defaults to the seed
   * loan (the prototype has one); routes should pass the session's loan.
   */
  loan?: Loan;
}

function meaningAccepts(meaning: MeaningGrade, concept: string): boolean {
  if (meaning.missingConcepts.includes(concept)) {
    return false;
  }
  return meaning.meaningCorrect || meaning.missingConcepts.length > 0;
}

/** R-GRADE-2: numeric halves need both checks; the meaning check alone grades the rest. */
function conceptSatisfied(det: DeterministicGrade, meaning: MeaningGrade, concept: string): boolean {
  const confident = meaning.confidence >= MIN_CONFIDENCE;
  const detOk = det.conceptsFound.includes(concept);
  const isNumeric = concept === NUMERIC_CONCEPT[det.factId];
  // An injection attempt may have swayed an LLM, so require the deterministic pass too.
  const needsDet = isNumeric || det.injection || meaning.source === "rules";
  return confident && meaningAccepts(meaning, concept) && (detOk || !needsDet);
}

function result(
  verdict: Verdict,
  det: DeterministicGrade,
  meaning: MeaningGrade,
  owed: readonly string[],
  reason: string,
): GradeResult {
  return { verdict, deterministic: det, meaning, owed: [...owed], reason };
}

function resolveReadback(
  det: DeterministicGrade,
  meaning: MeaningGrade,
  ctx: CombineContext,
  owed: readonly string[],
): GradeResult | null {
  const pending = ctx.pendingReadback;
  if (pending === null) {
    return null;
  }
  if (det.intent === "no") {
    return result("fail", det, meaning, owed, "She rejected the read-back without giving a new number");
  }
  if (det.intent !== "yes") {
    return null;
  }
  // "Haan" only adopts the pending number as her answer; it is still graded like any other.
  const loan = ctx.loan ?? SEED_LOAN;
  if (!matchesTarget(pending, det.factId, loan, false)) {
    return result("fail", det, meaning, owed, `She confirmed ${pending}, which is not the loan's figure`);
  }
  const numeric = NUMERIC_CONCEPT[det.factId];
  const remaining = owed.filter((c) => c !== numeric);
  if (remaining.length === 0) {
    return result("pass", det, meaning, [], `She confirmed her number ${pending}`);
  }
  return result("partial", det, meaning, remaining, `She confirmed ${pending}; still owed: ${remaining.join(", ")}`);
}

function nonAnswer(det: DeterministicGrade, meaning: MeaningGrade, owed: readonly string[]): GradeResult | null {
  if (det.intent === "question") {
    return result("question", det, meaning, owed, "She asked a question");
  }
  if (det.intent === "yes" || det.intent === "no") {
    return result("fail", det, meaning, owed, `A bare "${det.intent}" never passes a fact`);
  }
  if (det.intent === "dont_know") {
    return result("fail", det, meaning, owed, "She said she does not know");
  }
  return null;
}

function gradeAnswer(det: DeterministicGrade, meaning: MeaningGrade, owed: readonly string[]): GradeResult {
  const satisfied = owed.filter((c) => conceptSatisfied(det, meaning, c));
  const remaining = owed.filter((c) => !satisfied.includes(c));
  if (remaining.length === 0) {
    return result("pass", det, meaning, [], "Every concept was stated correctly");
  }
  const numeric = NUMERIC_CONCEPT[det.factId];
  const unsureOfRightNumber =
    numeric !== null &&
    remaining.includes(numeric) &&
    det.conceptsFound.includes(numeric) &&
    meaning.confidence < MIN_CONFIDENCE;
  if (unsureOfRightNumber) {
    return result("readback", det, meaning, owed, "A number was heard but the meaning check was unsure");
  }
  if (satisfied.length > 0) {
    return result("partial", det, meaning, remaining, `Correct: ${satisfied.join(", ")}; missing: ${remaining.join(", ")}`);
  }
  const heardWrong = det.numbers.length > 0 && det.numericOk === false;
  const reason = heardWrong ? `Wrong figure: heard ${det.numbers.join(", ")}` : `Missing: ${remaining.join(", ")}`;
  return result("fail", det, meaning, remaining, reason);
}

export function combine(det: DeterministicGrade, meaning: MeaningGrade, ctx: CombineContext): GradeResult {
  const owed = CONCEPTS[det.factId].filter((c) => !ctx.progress.conceptsPassed.includes(c));
  const tooShort = ctx.durationSec !== null && ctx.durationSec < MIN_SPEECH_SEC;
  if (det.intent === "empty" || tooShort) {
    return result("noise", det, meaning, owed, tooShort ? "Under 0.8 s of speech" : "Nothing was heard");
  }
  if (det.coachingCue) {
    return result("void", det, meaning, owed, "Prompting words from a second speaker");
  }
  return (
    resolveReadback(det, meaning, ctx, owed) ?? nonAnswer(det, meaning, owed) ?? gradeAnswer(det, meaning, owed)
  );
}
