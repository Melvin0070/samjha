// The model that speaks never decides. These checks sit on both sides of it:
// what was heard must be agreed by two recognisers, and what is spoken must
// carry only what the server put in the turn's lines.

import { forbiddenSpeech } from "./forbidden-speech";
import { NUMERIC_CONCEPT } from "./grader";
import { DAY_RES } from "./grader-patterns";
import { parseNumbers, parseNumbersDetailed } from "./numbers";
import type { DeterministicGrade, FactId, GradeResult, Verdict, Weekday } from "./types";

/** One recogniser's reading of the same answer clip. */
export interface Heard {
  provider: string;
  text: string;
}

export type Agreement = "agree" | "disagree" | "single";

/** Unclear answers in a row before the officer is told to move her somewhere quieter. */
export const MAX_DISAMBIGUATIONS = 2;

/** Counting words below this ("ek baar", "do hafte") are too common in speech to police. */
const SMALL_NUMBER_LIMIT = 10;

/**
 * What a reading amounts to for grading: whether the figure matched, which
 * parts of the fact it carried, and whether it was usable at all. Incidental
 * numbers ("ek hafte mein 870") do not enter into it. A wrong figure does:
 * two different wrong figures are a mishearing, not her mistake.
 */
function outcome(det: DeterministicGrade): string {
  const concepts = [...det.conceptsFound].sort().join(",");
  const contradicted = [...(det.contradictions ?? [])].sort().join(",");
  // Every figure, small ones too: "पाँच रुपये" against "सात रुपये" is a mishearing as much as 817 against 870.
  const wrongFigures = det.numericOk === false ? [...new Set(det.numbers)].sort((a, b) => a - b).join(",") : "";
  return [det.intent, String(det.numericOk), concepts, contradicted, det.rejected ?? "", wrongFigures].join("|");
}

/**
 * R-GUARD-2: two readings agree when they would be graded the same way, not
 * when their wording or every number in them matches. Readings that are both
 * wrong agree only on the same wrong figure.
 */
export function agree(primary: DeterministicGrade, second: DeterministicGrade | null): Agreement {
  if (second === null) {
    return "single";
  }
  return outcome(primary) === outcome(second) ? "agree" : "disagree";
}

export interface GuardContext {
  factId: FactId;
  /** A read-back is already waiting for her answer. */
  pendingReadback: number | null;
}

export interface Guarded {
  verdict: Verdict;
  reason: string | null;
}

const NOT_AN_ANSWER: ReadonlySet<Verdict> = new Set(["noise", "void", "question"]);

function carriesFigure(grade: GradeResult, factId: FactId): boolean {
  const numeric = NUMERIC_CONCEPT[factId];
  return numeric !== null && grade.deterministic.conceptsFound.includes(numeric);
}

/**
 * R-GUARD-2..4: turns the grade of the primary reading into the verdict the
 * session may act on, given how the recognisers agreed.
 */
export function guardVerdict(grade: GradeResult, agreement: Agreement, ctx: GuardContext): Guarded {
  const keep: Guarded = { verdict: grade.verdict, reason: null };
  if (NUMERIC_CONCEPT[ctx.factId] === null || NOT_AN_ANSWER.has(grade.verdict)) {
    return keep;
  }
  if (agreement === "disagree") {
    // Whichever reading is right, acting on either would be a guess. She is asked to say it
    // again, and neither figure is named, so the question cannot tell her the answer.
    return { verdict: "disambiguate", reason: "Recognisers disagree on what she said" };
  }
  const advancing = grade.verdict === "pass" || grade.verdict === "partial";
  const uncorroborated =
    agreement === "single" && advancing && ctx.pendingReadback === null && carriesFigure(grade, ctx.factId);
  if (uncorroborated) {
    return { verdict: "readback", reason: "One recogniser only; confirming her figure" };
  }
  return keep;
}

/**
 * R-FAIL-10: the verdict when the meaning check did not answer in time and the
 * rule-based check stood in. What the rules can pass stands, since they pass
 * nothing the deterministic check did not find. A fail they give is not hers
 * to carry: the slower check might have passed her, so she is asked again.
 */
export function lateMeaningVerdict(grade: GradeResult): Guarded {
  if (grade.verdict !== "fail") {
    return { verdict: grade.verdict, reason: null };
  }
  return { verdict: "disambiguate", reason: "The meaning check did not answer in time" };
}

/** A line the voice was handed, and how freely it may say it. */
export interface SpokenLine {
  text: string;
  freedom: "verbatim" | "rephrase";
}

/** Share of a verbatim line's words that must be heard in the speech for it to count as said. */
const MIN_SCRIPT_COVERAGE = 0.6;
/** Speech this many times longer than its lines is the model adding words of its own. */
const MAX_LENGTH_RATIO = 1.8;
const WORD_SPLIT = /[^\p{L}\p{M}]+/u;
const WEEKDAYS = Object.keys(DAY_RES) as Weekday[];

function words(text: string): string[] {
  return text
    .normalize("NFC")
    .toLowerCase()
    .split(WORD_SPLIT)
    .filter((w) => w !== "");
}

function largeFigures(text: string): number[] {
  return [...new Set(parseNumbers(text))].filter((n) => n >= SMALL_NUMBER_LIMIT);
}

function weekdaysIn(text: string): Weekday[] {
  return WEEKDAYS.filter((day) => DAY_RES[day].test(text));
}

/** A line's words other than its figures, which are checked as figures and may be written as numerals. */
function contentWords(text: string): string[] {
  return words(text).filter((w) => parseNumbers(w).length === 0);
}

function lineSaid(heard: ReadonlySet<string>, line: string): boolean {
  const expected = contentWords(line);
  if (expected.length === 0) {
    return true;
  }
  return expected.filter((w) => heard.has(w)).length / expected.length >= MIN_SCRIPT_COVERAGE;
}

/**
 * Wording: every line to be said as written must be there, and the speech as a
 * whole may not run far past its lines. The length limit holds for rephrased
 * lines too; without it, anything carrying the right figures would stand.
 */
function wordingFault(spoken: string, lines: readonly SpokenLine[]): string | null {
  const spokenWords = words(spoken);
  const heard = new Set(spokenWords);
  if (lines.some((l) => l.freedom === "verbatim" && !lineSaid(heard, l.text))) {
    return "strayed from the line it was given";
  }
  const scriptWords = words(lines.map((l) => l.text).join(" "));
  if (scriptWords.length > 0 && spokenWords.length > scriptWords.length * MAX_LENGTH_RATIO) {
    return "added words of its own";
  }
  return null;
}

const NEGATION_WORDS: ReadonlySet<string> = new Set(["नहीं", "नही", "ना", "न", "नहि", "मत", "जनि", "nahi", "nahin", "na", "not", "no"]);

function negations(ws: readonly string[]): number {
  return ws.filter((w) => NEGATION_WORDS.has(w)).length;
}

function smallFigures(text: string): number[] {
  return [...new Set(parseNumbers(text))].filter((n) => n < SMALL_NUMBER_LIMIT);
}

/**
 * Lines that are all to be said as written leave no room for a changed small figure
 * ("तीन दिन" → "सात दिन") or an added "नहीं", either of which flips the meaning while
 * keeping most of the words. Rephrased lines may legitimately add both.
 */
function verbatimMeaningFault(spoken: string, lines: readonly SpokenLine[]): string | null {
  if (lines.length === 0 || lines.some((l) => l.freedom !== "verbatim")) {
    return null;
  }
  const script = lines.map((l) => l.text).join(" ");
  const givenSmall = new Set(smallFigures(script));
  const straySmall = smallFigures(spoken).filter((n) => !givenSmall.has(n));
  if (straySmall.length > 0) {
    return `said a figure it was not given (${straySmall.join(", ")})`;
  }
  if (negations(words(spoken)) > negations(words(script))) {
    return "added a negation to a line it was given";
  }
  return null;
}

function strayFault(said: readonly number[], given: ReadonlySet<number>): string | null {
  const stray = [...new Set(said)].filter((n) => n >= SMALL_NUMBER_LIMIT && !given.has(n));
  return stray.length > 0 ? `said a figure it was not given (${stray.join(", ")})` : null;
}

function wrongDayFault(spoken: string, script: string): string | null {
  const givenDays = weekdaysIn(script);
  const wrongDay = weekdaysIn(spoken).find((day) => !givenDays.includes(day));
  return wrongDay ? `named a day it was not given (${wrongDay})` : null;
}

const LAST_WORD_BREAK = /[^\p{L}\p{M}\p{N}](?=[\p{L}\p{M}\p{N}]*$)/u;

/**
 * R-GUARD-7: the fault that is already certain part-way through the speech, so it
 * can be cut before she hears the rest. Only a figure or weekday the model was
 * not given can be judged early; a dropped figure or a strayed line needs the
 * whole speech. The last word may be half-written, and a figure counts only once
 * a word follows it: "आठ सौ" may still be on its way to "आठ सौ सत्तर".
 */
export function earlySpeechFault(partial: string, lines: readonly SpokenLine[]): string | null {
  const cut = partial.search(LAST_WORD_BREAK);
  if (cut < 0) {
    return null;
  }
  const settled = partial.slice(0, cut);
  const script = lines.map((l) => l.text).join(" ");
  const { tokens, numbers } = parseNumbersDetailed(settled);
  const finished = numbers.filter((n) => n.end < tokens.length).map((n) => n.value);
  return forbiddenSpeech(settled) ?? strayFault(finished, new Set(largeFigures(script))) ?? wrongDayFault(settled, script);
}

/**
 * R-GUARD-5, R-GUARD-6: why the model's speech cannot stand, or null when it can.
 * The only figures and weekdays it may say are the ones in this turn's lines.
 * Number words are compared as figures, so "870" and "आठ सौ सत्तर" are the same.
 */
export function speechFault(spoken: string, lines: readonly SpokenLine[]): string | null {
  const forbidden = forbiddenSpeech(spoken);
  if (forbidden) return forbidden;
  const script = lines.map((l) => l.text).join(" ");
  const given = new Set(largeFigures(script));
  const said = new Set(largeFigures(spoken));
  const stray = strayFault([...said], given);
  if (stray) {
    return stray;
  }
  const dropped = [...given].filter((n) => !said.has(n));
  if (dropped.length > 0) {
    return `left out a figure (${dropped.join(", ")})`;
  }
  const wrongDay = wrongDayFault(spoken, script);
  if (wrongDay) {
    return wrongDay;
  }
  return verbatimMeaningFault(spoken, lines) ?? wordingFault(spoken, lines);
}
