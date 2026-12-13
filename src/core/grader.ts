import { analyseClause, asWeekly, isClauseFact } from "./check-facts";
import { coachingCue } from "./coaching";
import {
  analyseDay,
  analyseInsurance,
  analyseNumeric,
  type CheckResult,
  clausesOf,
  countsTime,
  isEcho,
} from "./grader-checks";
import {
  APPROX_RE,
  DONT_KNOW_RE,
  INJECTION_RES,
  INSURANCE_DEATH_RE,
  LEFTOVER_LETTERS_RE,
  NO_WORDS_RE,
  QUESTION_MARK_RE,
  QUESTION_RE,
  STRONG_QUESTION_RE,
  TRAILING_CHECK_RE,
  YES_WORDS_RE,
} from "./grader-patterns";
import { SEED_LOAN } from "./loan";
import { type NumberSpan, parseNumbersDetailed, tokenize } from "./numbers";
import { cannedReexplain, LINE_IDS, lineTextFor } from "./script";
import { derived } from "./script-text";
import { isRepeatRequest } from "./turn-taking";
import {
  type DeterministicGrade,
  FACT_ORDER,
  type FactId,
  type FactProgress,
  type GradeResult,
  type ClauseFactId,
  type Intent,
  LANGS,
  type Loan,
  type MeaningGrade,
  type Verdict,
} from "./types";

export const CONCEPTS: Readonly<Record<FactId, readonly string[]>> = {
  cash_in_hand: ["amount"],
  instalment: ["amount", "day"],
  weeks: ["count"],
  total: ["amount"],
  insurance: ["death_clears_loan"],
  penalty: ["amount"],
  can_lose: ["asset", "taken"],
  others_owe: ["who"],
  can_change: ["rate", "instalment"],
};

/** The concept graded by number, if the fact has one. */
export const NUMERIC_CONCEPT: Readonly<Record<FactId, string | null>> = {
  cash_in_hand: "amount",
  instalment: "amount",
  weeks: "count",
  total: "amount",
  insurance: null,
  penalty: "amount",
  can_lose: null,
  others_owe: null,
  can_change: null,
};

export const MIN_CONFIDENCE = 0.7;
export const MIN_SPEECH_SEC = 0.8;
/** Nobody speaks faster than this; more words in a short clip means the clip or its timing is bad. */
const MAX_WORDS_PER_SEC = 6;
export const APPROX_TOLERANCE = 0.01;
const RULES_CONFIDENT = 0.9;
const BENIGN_NUMBER = 1;
/**
 * Reading out this many distinct fact answers at once is reciting, not understanding.
 * Only the facts' own answers count, so explaining how a figure is made
 * ("चालीस हज़ार में से आठ सौ फीस और छह सौ बीमा") is not a dump.
 */
export const FIGURE_DUMP_MIN = 4;
const REEXPLAIN_ATTEMPTS = [1, 2];

export { isEcho } from "./grader-checks";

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
    can_lose: null,
    others_owe: null,
    can_change: null,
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

/** Clause facts carry no figure of their own. */
const NO_FIGURES: Record<ClauseFactId, never[]> = { can_lose: [], others_owe: [], can_change: [] };

/** Figures that may sit beside the answer because they explain how it is made. */
function allowedBeside(factId: FactId, loan: Loan, heard: ReadonlySet<number>): Set<number> {
  const byFact: Record<FactId, number[]> = {
    cash_in_hand: [loan.principal, loan.fee, loan.insurancePremium, loan.fee + loan.insurancePremium],
    instalment: [loan.weeks, loan.totalRepayment, loan.principal],
    weeks: [loan.instalment, loan.totalRepayment],
    total: [loan.instalment, loan.weeks, loan.principal, loan.totalRepayment - loan.principal],
    insurance: [loan.insurancePremium, loan.principal],
    penalty: [loan.instalment],
    ...NO_FIGURES,
  };
  // Samjha's own re-explanations use these ("दो हफ्ते छूटे तो सौ", "महीने में करीब साढ़े तीन हज़ार");
  // saying them back is understanding, not a rival answer.
  const d = derived(loan);
  const reexplained: Record<FactId, number[]> = {
    cash_in_hand: [d.deductions],
    instalment: [d.monthly, d.instalmentRest, d.instalmentShortOfThousand],
    weeks: [d.weeksOverFifty],
    total: [d.extra],
    insurance: [],
    penalty: [],
    ...NO_FIGURES,
  };
  // These are also the likeliest wrong answers (50 weeks, ₹800, ₹1000, ₹100 late), so they are allowed
  // only with the other half of Samjha's split: "पचास और दो", "आठ सौ और सत्तर", "हज़ार से एक सौ तीस कम", "दो हफ्ते … सौ".
  const split: Record<FactId, [number, number][]> = {
    cash_in_hand: [],
    instalment: [
      [d.instalmentHundreds, d.instalmentRest],
      [d.instalmentShortOfThousand + loan.instalment, d.instalmentShortOfThousand],
    ],
    weeks: [[d.weeksRound, d.weeksOverFifty]],
    total: [],
    insurance: [],
    penalty: [[loan.latePenaltyPerWeek * TWO, TWO]],
    ...NO_FIGURES,
  };
  const paired = split[factId].filter(([, partner]) => heard.has(partner)).map(([figure]) => figure);
  return new Set([...byFact[factId], ...reexplained[factId], ...paired, BENIGN_NUMBER]);
}

function isFigureDump(numbers: number[], loan: Loan): boolean {
  const answers = new Set<number>();
  for (const f of FACT_ORDER) {
    const target = targetFor(f, loan);
    if (target !== null) {
      answers.add(target);
    }
  }
  return new Set(numbers.filter((n) => answers.has(n))).size >= FIGURE_DUMP_MIN;
}

const scriptLineCache = new Map<string, string[]>();

/** Every line Samjha can say for this loan, in all languages, for the echo check. */
function scriptLines(loan: Loan): string[] {
  const key = JSON.stringify(loan);
  const cached = scriptLineCache.get(key);
  if (cached) {
    return cached;
  }
  const lines: string[] = [];
  for (const lang of LANGS) {
    for (const id of LINE_IDS) {
      lines.push(lineTextFor(lang, id, loan));
    }
    for (const clause of loan.clauses ?? []) {
      lines.push(clause.explain[lang], clause.ask[lang]);
    }
    for (const f of FACT_ORDER) {
      for (const attempt of REEXPLAIN_ATTEMPTS) {
        lines.push(cannedReexplain(f, lang, attempt, [], loan));
      }
    }
  }
  scriptLineCache.set(key, lines);
  return lines;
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

function isOnly(content: string, re: RegExp): boolean {
  return !LEFTOVER_LETTERS_RE.test(content.replace(re, " "));
}

function detectIntent(original: string, content: string, anyConcept: boolean, hasNumbers: boolean, risingFigure: boolean): Intent {
  if (!LEFTOVER_LETTERS_RE.test(original)) {
    return "empty";
  }
  if (content.trim() !== "" && !risingFigure && (QUESTION_MARK_RE.test(content) || STRONG_QUESTION_RE.test(content))) {
    return "question";
  }
  if (anyConcept || content.trim() === "") {
    return "answer";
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

const NOT_GRADED: CheckResult = { found: false, contradicted: false, rejected: null };

interface ConceptChecks {
  numeric: CheckResult;
  day: CheckResult;
  insurance: CheckResult;
}

interface Heard {
  numbers: number[];
  amountFigures: number[];
}

/** "दो" alone reads as "give", so the parser leaves "दो हफ्ते" unparsed; as the other half of a split it is a two. */
const TWO_WORDS: ReadonlySet<string> = new Set(["दो", "दू", "दुइ", "do", "two"]);
const TWO = 2;

const PAIR_CONNECTORS: ReadonlySet<string> = new Set(["और", "aur", "आ", "अउर", "+", "plus", "प्लस"]);
const WEEK_WORD_RE = /^(?:हफ्त|हफ़्त|हप्त|सप्ताह|hafte|hafta|week)/u;

/**
 * "दो" is usually "give", so it counts as the 2 of Samjha's split only where it is one:
 * "पचास और दो", "दो हफ्ते छूटे". Otherwise "सौ रुपये लगेगा, पचास रुपये दो" would unlock ₹100.
 */
function isSplitTwo(tokens: readonly string[], i: number): boolean {
  const t = tokens[i] ?? "";
  if (!(TWO_WORDS.has(t) || t === String(TWO))) {
    return false;
  }
  return PAIR_CONNECTORS.has(tokens[i - 1] ?? "") || WEEK_WORD_RE.test(tokens[i + 1] ?? "");
}

function heardFigures(tokens: readonly string[], spans: readonly NumberSpan[]): Set<number> {
  const heard = new Set(spans.map((s) => s.value).filter((v) => v !== TWO));
  if (tokens.some((_, i) => isSplitTwo(tokens, i))) {
    heard.add(TWO);
  }
  return heard;
}

/** "कुल पैंतालीस हज़ार…", "चालीस हज़ार के लोन का": another of the loan's quantities, named as such. */
const CONTEXT_BEFORE: ReadonlySet<string> = new Set(["कुल", "टोटल", "total", "kul", "सब", "पूरा", "पूरे"]);
const LOAN_WORDS: ReadonlySet<string> = new Set(["लोन", "loan", "कर्ज", "कर्ज़", "करजा", "कर्जा"]);
const OF_WORDS: ReadonlySet<string> = new Set(["का", "के", "की", "ka", "ke", "ki"]);

function framedAsOther(tokens: readonly string[], span: NumberSpan): boolean {
  const next = tokens[span.end] ?? "";
  const after = tokens[span.end + 1] ?? "";
  return (
    CONTEXT_BEFORE.has(tokens[span.start - 1] ?? "") || LOAN_WORDS.has(next) || (OF_WORDS.has(next) && LOAN_WORDS.has(after))
  );
}

function runChecks(factId: FactId, content: string, loan: Loan, approx: boolean): ConceptChecks & Heard {
  const { tokens, numbers: spans } = parseNumbersDetailed(content);
  const clauses = clausesOf(tokens);
  const numeric =
    targetFor(factId, loan) === null
      ? NOT_GRADED
      : analyseNumeric({
          clauses,
          spans,
          factId,
          isTarget: (v) => matchesTarget(v, factId, loan, approx),
          allowed: allowedBeside(factId, loan, heardFigures(tokens, spans)),
        });
  const day = factId === "instalment" ? analyseDay(clauses, loan.instalmentDay) : NOT_GRADED;
  const insurance = factId === "insurance" ? analyseInsurance(content, INSURANCE_DEATH_RE.test(content)) : NOT_GRADED;
  const amountFigures = spans.filter((s) => !(countsTime(tokens, s) || framedAsOther(tokens, s))).map((s) => s.value);
  return { numeric, day, insurance, numbers: spans.map((s) => s.value), amountFigures };
}

function checkFor(concept: string, factId: FactId, checks: ConceptChecks, content: string, loan: Loan): CheckResult {
  if (isClauseFact(factId)) {
    return analyseClause(content, loan, factId, concept);
  }
  if (concept === NUMERIC_CONCEPT[factId]) {
    return checks.numeric;
  }
  if (concept === "day") {
    return checks.day;
  }
  return checks.insurance;
}

function rejection(numbers: number[], loan: Loan, echo: boolean, checks: ConceptChecks): string | null {
  if (echo) {
    return "repeats one of Samjha's own lines";
  }
  if (isFigureDump(numbers, loan)) {
    return "reads out most of the loan's figures at once";
  }
  return checks.numeric.rejected ?? checks.day.rejected ?? checks.insurance.rejected;
}

export function gradeDeterministic(factId: FactId, heard: string, loan: Loan, overSamjha = false): DeterministicGrade {
  // Recognisers differ in how they encode the same letter (फ़ as one code point or two); NFC makes them one.
  const transcript = heard.normalize("NFC");
  const { content, injection } = stripInjection(transcript);
  const approx = APPROX_RE.test(content);
  const { numbers, amountFigures, ...checks } = runChecks(factId, asWeekly(content, loan), loan, approx);
  const echo = isEcho(content, scriptLines(loan));
  const rejected = rejection(numbers, loan, echo, checks);
  const found: string[] = [];
  const contradictions: string[] = [];
  for (const concept of CONCEPTS[factId]) {
    const check = checkFor(concept, factId, checks, content, loan);
    if (check.contradicted) {
      contradictions.push(concept);
    } else if (check.found && rejected === null) {
      found.push(concept);
    }
  }
  const numericConcept = NUMERIC_CONCEPT[factId];
  const risingFigure = numericConcept !== null && found.includes(numericConcept) && new Set(numbers).size === 1 &&
    QUESTION_MARK_RE.test(content) && !QUESTION_RE.test(content) && !TRAILING_CHECK_RE.test(content);
  let intent = echo ? "answer" : detectIntent(transcript, content, found.length > 0, numbers.length > 0, risingFigure);
  if (!echo && (isRepeatRequest(factId, content) || (overSamjha && intent === "yes"))) {
    intent = "repeat";
  }
  return {
    factId,
    numbers,
    numericOk: numericConcept === null ? null : found.includes(numericConcept),
    approx,
    conceptsFound: found,
    conceptsMissing: CONCEPTS[factId].filter((c) => !found.includes(c)),
    intent,
    coachingCue: coachingCue(transcript) !== null,
    injection,
    contradictions,
    rejected,
    echo,
    wrongDay: checks.day.otherDay === true,
    unsure: risingFigure || UNSURE_RE.test(content),
    words: tokenize(content).length,
    amountFigures,
  };
}

/** Keyless meaning check: mirrors the deterministic pass with a fixed confidence. */
// The loan is part of the shared signature so the LLM and rules checks are interchangeable.
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function rulesMeaning(det: DeterministicGrade, factId: FactId, _loan: Loan): MeaningGrade {
  const answered = det.intent === "answer";
  return {
    meaningCorrect: answered && det.conceptsMissing.length === 0,
    missingConcepts: answered ? [...det.conceptsMissing] : [...CONCEPTS[factId]],
    extractedNumbers: [...det.numbers],
    confidence: det.intent === "empty" ? 0 : RULES_CONFIDENT,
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

/**
 * Whether the meaning check stands behind this concept. When it says the answer
 * is wrong, a concept is accepted only if it named a different one of this
 * fact's concepts as the missing part. A model that says "wrong" and names
 * something we do not know has told us nothing about which part is right.
 */
function meaningAccepts(meaning: MeaningGrade, concept: string, factId: FactId): boolean {
  if (meaning.missingConcepts.includes(concept)) {
    return false;
  }
  if (meaning.meaningCorrect) {
    return true;
  }
  return meaning.missingConcepts.some((missing) => CONCEPTS[factId].includes(missing));
}

/** R-GRADE-2: numeric halves need both checks; the meaning check alone grades the rest. */
function conceptSatisfied(det: DeterministicGrade, meaning: MeaningGrade, concept: string): boolean {
  if (det.contradictions?.includes(concept)) {
    return false;
  }
  const confident = meaning.confidence >= MIN_CONFIDENCE;
  const detOk = det.conceptsFound.includes(concept);
  const isNumeric = concept === NUMERIC_CONCEPT[det.factId];
  // An injection attempt may have swayed an LLM, so require the deterministic pass too.
  const needsDet = isNumeric || det.injection || meaning.source === "rules";
  return confident && meaningAccepts(meaning, concept, det.factId) && (detOk || !needsDet);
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
  // Only a figure that already matched is ever read back, hedge included ("लगभग 38,500"),
  // so her "हाँ" is held to the same tolerance that figure was.
  if (!matchesTarget(pending, det.factId, loan, true)) {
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
  if (det.intent === "repeat") {
    return result("question", det, meaning, owed, "She asked for another explanation or was not answering yet");
  }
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

/** Rule-detected problems no meaning check can override. */
function unusable(det: DeterministicGrade, meaning: MeaningGrade, owed: readonly string[]): GradeResult | null {
  if (det.rejected) {
    return result("fail", det, meaning, owed, `Not gradable: ${det.rejected}`);
  }
  if (det.contradictions && det.contradictions.length > 0) {
    return result("fail", det, meaning, owed, `She negated or contradicted: ${det.contradictions.join(", ")}`);
  }
  return null;
}

function gradeAnswer(det: DeterministicGrade, meaning: MeaningGrade, owed: readonly string[]): GradeResult {
  const satisfied = owed.filter((c) => conceptSatisfied(det, meaning, c));
  const remaining = owed.filter((c) => !satisfied.includes(c));
  const numeric = NUMERIC_CONCEPT[det.factId];
  // Only a single heard number may be read back; reading the target out of a list would be an oracle.
  const singleNumber = new Set(det.numbers).size === 1;
  // "आठ सौ सत्तर शायद, पता नहीं": the right figure, said as a guess. Her own figure is read back
  // for her to confirm rather than kept on a maybe, whether or not the rest of the fact is there.
  // A second figure beside it does not change that: the numeric concept is only satisfied when
  // the others explain the answer ("चालीस हज़ार में से…"), and it is her own figure that is read back.
  const guessed = det.unsure === true && numeric !== null && satisfied.includes(numeric);
  if (guessed) {
    // What she said plainly alongside the guess (the day) is kept; only the figure waits for her "हाँ".
    const stillOwed = owed.filter((c) => c === numeric || !satisfied.includes(c));
    return result("readback", det, meaning, stillOwed, "She gave the figure as a guess");
  }
  if (remaining.length === 0) {
    return result("pass", det, meaning, [], "Every concept was stated correctly");
  }
  const unsureOfRightNumber =
    numeric !== null &&
    singleNumber &&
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

/**
 * R-FAIL-2: a clip under 0.8 s is noise unless it carries an answer she could have
 * said in that time. "पता नहीं" and "पचास रुपये" are short and real; treating them
 * as noise would ask her the same thing forever.
 */
function tooShortToGrade(det: DeterministicGrade, durationSec: number | null): boolean {
  if (durationSec === null || durationSec >= MIN_SPEECH_SEC) {
    return false;
  }
  const carriesAnswer = det.intent !== "answer" || det.numbers.length > 0 || det.conceptsFound.length > 0;
  const sayable = det.words !== undefined && det.words <= durationSec * MAX_WORDS_PER_SEC;
  return !(carriesAnswer && sayable);
}

/** She says she is not sure: "शायद", "पता नहीं", "maybe". */
const UNSURE_RE =
  /शायद|सायद|पता\s*(?:नहीं|नही|ना)(?![\p{L}\p{M}])|shayad|sayad|maybe|perhaps|not\s*sure|pata\s*(?:nahi|nahin|na)(?![a-z])/iu;

/** Counting words below this ("एक बार", "दो हफ्ते") are too common in speech to be a claim about the fact. */
const SMALL_FIGURE = 10;

/**
 * R-GRADE-5 keeps the half she got right, but not against her own later words:
 * a different amount or a different day, said after that half passed, takes it back.
 * A count of weeks or time is exempt, as it sits beside an amount without claiming to be one
 * ("हर मंगलवार, बावन हफ्ते तक"), and so is a figure named as another quantity ("कुल पैंतालीस हज़ार",
 * "चालीस हज़ार के लोन का"); any other figure said as an amount, even one of the loan's, is a new claim.
 */
function takesBack(det: DeterministicGrade, ctx: CombineContext): { reason: string; concept: string } | null {
  const passed = ctx.progress.conceptsPassed;
  const numeric = NUMERIC_CONCEPT[det.factId];
  if (passed.includes("day") && det.wrongDay) {
    return { reason: "She now names a different day", concept: "day" };
  }
  if (numeric !== null && passed.includes(numeric) && det.numericOk === false) {
    const amounts = det.amountFigures ?? det.numbers;
    const other = amounts.find((n) => n >= SMALL_FIGURE);
    if (other !== undefined) {
      return { reason: `She now gives a different figure (${other})`, concept: numeric };
    }
  }
  return null;
}

export function combine(det: DeterministicGrade, meaning: MeaningGrade, ctx: CombineContext): GradeResult {
  const owed = CONCEPTS[det.factId].filter((c) => !ctx.progress.conceptsPassed.includes(c));
  if (det.intent !== "empty" && det.coachingCue) {
    // Before the length check: a prompt is a prompt however short the clip (R-FAIL-4).
    return result("void", det, meaning, owed, "Prompting words from a second speaker");
  }
  const tooShort = tooShortToGrade(det, ctx.durationSec);
  if (det.intent === "empty" || tooShort) {
    return result("noise", det, meaning, owed, tooShort ? "Under 0.8 s and no answer she could have said in that time" : "Nothing was heard");
  }
  const takenBack = det.intent === "answer" ? takesBack(det, ctx) : null;
  if (takenBack !== null) {
    // The retracted half is owed again, so the re-explanation and the next ask cover it.
    return result("fail", det, meaning, [...owed, takenBack.concept], takenBack.reason);
  }
  return (
    resolveReadback(det, meaning, ctx, owed) ??
    nonAnswer(det, meaning, owed) ??
    unusable(det, meaning, owed) ??
    gradeAnswer(det, meaning, owed)
  );
}
