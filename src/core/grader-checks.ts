// Clause-aware checks behind gradeDeterministic: negation, several candidates,
// wrong units, weekdays, insurance contradictions and echo of Samjha's own lines.
import { ALTERNATION_WORDS, CLEARED_RE, DAY_RES, DEATH_STRIP_RE } from "./grader-patterns";
import type { NumberSpan } from "./numbers";
import { tokenize, wordKey } from "./numbers";
import type { FactId, Weekday } from "./types";

const NEGATORS: ReadonlySet<string> = new Set([
  "नहीं", "नही", "ना", "न", "नहि", "नै", "नइखे", "मत", "nahi", "nahin", "nai", "na", "not", "no", "mat", "never",
]);
/** "नहीं तो" / "ना त" means "otherwise" and starts a new clause rather than negating. */
const OTHERWISE: ReadonlySet<string> = new Set(["तो", "त", "तऽ", "तँ", "to", "tau", "then"]);
/** "पचास से ज़्यादा नहीं": a negated comparison bounds the figure, it does not deny it. */
const COMPARATIVES: ReadonlySet<string> = new Set([
  "ज़्यादा", "ज्यादा", "जादा", "जियादा", "अधिक", "ढेर", "बेसी", "कम", "zyada", "jyada", "jada", "adhik", "kam", "more", "less",
]);
const CLAUSE_WORDS: ReadonlySet<string> = new Set(["लेकिन", "बाकिर", "मगर", "मुदा", "but", "lekin", "magar", "bakir"]);
const LIST_CONNECTORS: ReadonlySet<string> = new Set(["और", "आ", "aur", "and", "&", "फिर", "phir"]);
const LETTER_OR_DIGIT_RE = /^[\p{L}\p{M}\p{N}]/u;

const TIME_UNITS: ReadonlySet<string> = new Set([
  "मिनट", "minute", "minutes", "घंटा", "घंटे", "घण्टा", "ghanta", "ghante", "hour", "hours", "सेकंड", "second", "seconds",
  "दिन", "din", "day", "days", "महीना", "महीने", "महीनों", "महिना", "महिने", "mahina", "mahine", "month", "months",
  "साल", "बरस", "saal", "sal", "year", "years",
]);
const MONEY_UNITS: ReadonlySet<string> = new Set([
  "रुपया", "रुपये", "रुपए", "रुपैया", "टाका", "rupaya", "rupaye", "rupees", "rupee", "rs",
]);
const WEEKLY_RE = /हर\s*(?:हफ्त|हफ़्त|हप्त|सप्ताह)|प्रति\s*(?:सप्ताह|हफ्त)|per\s*week|weekly|har\s*haft/iu;
const MONTHLY_RE = /हर\s*मही|महीने\s*(?:में|का|के)|महीना\s*में|प्रति\s*माह|per\s*month|monthly|har\s*mahi/iu;

export const ECHO_MIN_TRIGRAMS = 6;
export const ECHO_OVERLAP = 0.7;
/**
 * A correct short answer is naturally a fragment of the explanation, so an echo
 * must also reproduce at least half of the line itself.
 */
export const ECHO_LINE_COVERAGE = 0.5;
const TRIGRAM = 3;

export interface Clauses {
  tokens: string[];
  ids: number[];
}

function isPunctuation(token: string): boolean {
  return !LETTER_OR_DIGIT_RE.test(token);
}

/** Clause index per token: punctuation, "लेकिन/but" and "नहीं तो" start a new clause. */
export function clausesOf(tokens: string[]): Clauses {
  const ids: number[] = [];
  let id = 0;
  for (const [i, t] of tokens.entries()) {
    const otherwise = NEGATORS.has(t) && OTHERWISE.has(tokens[i + 1] ?? "");
    if (isPunctuation(t) || CLAUSE_WORDS.has(t) || otherwise) {
      id += 1;
    }
    ids.push(id);
  }
  return { tokens, ids };
}

/** A negator later in the same clause, not part of "otherwise" or a comparison. */
export function negatedAfter(c: Clauses, index: number): boolean {
  const clause = c.ids[index];
  for (let j = index + 1; j < c.tokens.length && c.ids[j] === clause; j++) {
    const t = c.tokens[j] ?? "";
    if (COMPARATIVES.has(t)) {
      return false;
    }
    if (NEGATORS.has(t) && !OTHERWISE.has(c.tokens[j + 1] ?? "")) {
      return true;
    }
  }
  return false;
}

export interface NumericInput {
  clauses: Clauses;
  spans: NumberSpan[];
  factId: FactId;
  isTarget: (value: number) => boolean;
  /** Other figures that may sit beside the answer when they explain it. */
  allowed: ReadonlySet<number>;
}

export interface CheckResult {
  found: boolean;
  contradicted: boolean;
  rejected: string | null;
}

const MARKER_WINDOW = 2;

function wrongUnit(factId: FactId, c: Clauses, span: NumberSpan): boolean {
  const next = c.tokens[span.end] ?? "";
  if (factId === "weeks") {
    return TIME_UNITS.has(next) || MONEY_UNITS.has(next);
  }
  if (TIME_UNITS.has(next)) {
    return true;
  }
  // "45240 हर हफ्ते" / "हर महीने 870": a rate word right beside the figure changes what it means.
  const near = c.tokens.slice(Math.max(0, span.start - MARKER_WINDOW), span.end + MARKER_WINDOW).join(" ");
  if (factId === "total") {
    return WEEKLY_RE.test(near);
  }
  return factId === "instalment" && MONTHLY_RE.test(near);
}

const WEEK_UNITS: ReadonlySet<string> = new Set(["हफ्ता", "हफ्ते", "हफ़्ता", "हफ़्ते", "हप्ता", "सप्ताह", "hafta", "hafte", "week", "weeks"]);

function hasUnit(c: Clauses, span: NumberSpan): boolean {
  const next = c.tokens[span.end] ?? "";
  return TIME_UNITS.has(next) || MONEY_UNITS.has(next) || WEEK_UNITS.has(next);
}

/**
 * "870 52": nothing but list connectors or punctuation between two figures, and
 * no unit word to say which is which ("870 बावन हफ्ते" is fine).
 */
function bareNeighbours(c: Clauses, a: NumberSpan, b: NumberSpan): boolean {
  const [first, second] = a.start < b.start ? [a, b] : [b, a];
  const onlyConnectors = c.tokens.slice(first.end, second.start).every((t) => LIST_CONNECTORS.has(t) || isPunctuation(t));
  return onlyConnectors && !(hasUnit(c, first) || hasUnit(c, second));
}

function offersAlternative(c: Clauses, a: NumberSpan, b: NumberSpan): boolean {
  const [first, second] = a.start < b.start ? [a, b] : [b, a];
  return c.tokens.slice(first.end, second.start).some((t) => ALTERNATION_WORDS.has(t));
}

function otherNumberProblem(input: NumericInput, valid: NumberSpan[]): string | null {
  const others = input.spans.filter((s) => !input.isTarget(s.value));
  for (const o of others) {
    if (valid.some((m) => offersAlternative(input.clauses, m, o))) {
      return `offers alternatives (${o.value})`;
    }
    if (!input.allowed.has(o.value)) {
      return `several candidate numbers (${o.value})`;
    }
    if (valid.some((m) => bareNeighbours(input.clauses, m, o))) {
      return `a bare list of numbers (${o.value})`;
    }
  }
  return null;
}

/** R-GRADE-2/3: one candidate for the quantity, in the right unit, not negated. */
export function analyseNumeric(input: NumericInput): CheckResult {
  const valid = input.spans.filter(
    (s) => input.isTarget(s.value) && !wrongUnit(input.factId, input.clauses, s),
  );
  if (valid.length === 0) {
    return { found: false, contradicted: false, rejected: null };
  }
  if (valid.some((s) => negatedAfter(input.clauses, s.end - 1))) {
    return { found: false, contradicted: true, rejected: null };
  }
  const rejected = otherNumberProblem(input, valid);
  return { found: rejected === null, contradicted: false, rejected };
}

/** R-GRADE-5: exactly one weekday stated positively, and it is hers. */
export function analyseDay(c: Clauses, day: Weekday): CheckResult {
  const positive = new Set<Weekday>();
  let contradicted = false;
  for (const [i, t] of c.tokens.entries()) {
    for (const d of Object.keys(DAY_RES) as Weekday[]) {
      if (!DAY_RES[d].test(t)) {
        continue;
      }
      if (!negatedAfter(c, i)) {
        positive.add(d);
      } else if (d === day) {
        contradicted = true;
      }
    }
  }
  if (contradicted) {
    return { found: false, contradicted, rejected: null };
  }
  if (positive.size > 1) {
    return { found: false, contradicted: false, rejected: "several weekdays" };
  }
  return { found: positive.has(day), contradicted: false, rejected: null };
}

const NEG_WORD_RE =
  /(?<![\p{L}\p{M}])(?:नहीं|नही|ना|न|नहि|नै|नइखे|मत|nahi|nahin|nai|na|not|no|mat|never|won'?t|don'?t)(?![\p{L}\p{M}])/iu;
const GOD_FORBID_RE = /भगवान\s*(?:न|ना|नहि)\s*\S+|god\s*forbid/giu;
const INSURER_RE = /बीमा|इंश्योरेंस|इन्श्योरेंस|कंपनी|कम्पनी|bima|beema|insurance|insurer|company/iu;
const PAY_VERB_RE =
  /(?<![\p{L}\p{M}])(?:भर|दे|दी|चुका|लौटा|bhar\w*|de(?:ga|gi|na|ni|nge)?(?![\p{L}])|dena|chuka\w*|lauta\w*|pay\w*)/iu;
const FAMILY_RE =
  /परिवार|घर|बच्च|बेटा|बेटी|बेटे|पति|केहू|कोई|किसी|केओ|family|ghar|bachch|kisi|koi|nobody|no\s*one/iu;

function clauseTexts(content: string): string[] {
  const c = clausesOf(tokenize(content));
  const texts: string[] = [];
  for (const [i, t] of c.tokens.entries()) {
    const id = c.ids[i] ?? 0;
    texts[id] = `${texts[id] ?? ""} ${t}`;
  }
  return texts.filter((t) => t !== undefined);
}

type ClauseReading = "positive" | "contradiction" | null;

function readInsuranceClause(raw: string): ClauseReading {
  const clause = raw.replace(GOD_FORBID_RE, " ").replace(DEATH_STRIP_RE, " ");
  const neg = NEG_WORD_RE.test(clause);
  const pays = PAY_VERB_RE.test(clause);
  const family = FAMILY_RE.test(clause);
  if (family && pays) {
    return neg ? "positive" : "contradiction";
  }
  if (CLEARED_RE.test(clause)) {
    return neg ? "contradiction" : "positive";
  }
  if (INSURER_RE.test(clause) && neg) {
    return "contradiction";
  }
  if (INSURER_RE.test(clause) && pays) {
    return "positive";
  }
  return null;
}

/** R-GRADE-6: death clears the loan, with no clause saying the opposite. */
export function analyseInsurance(content: string, mentionsDeath: boolean): CheckResult {
  let positive = false;
  let contradicted = false;
  for (const clause of clauseTexts(content)) {
    const reading = readInsuranceClause(clause);
    positive = positive || reading === "positive";
    contradicted = contradicted || reading === "contradiction";
  }
  return { found: mentionsDeath && positive && !contradicted, contradicted, rejected: null };
}

function trigrams(text: string): Set<string> {
  const keys = tokenize(text)
    .filter((t) => !isPunctuation(t))
    .map(wordKey);
  const grams = new Set<string>();
  for (let i = 0; i + TRIGRAM <= keys.length; i++) {
    grams.add(keys.slice(i, i + TRIGRAM).join(" "));
  }
  return grams;
}

/** Speaker echo or parroting: most of her word trigrams come from one of Samjha's lines. */
export function isEcho(transcript: string, spokenLines: string[]): boolean {
  const said = trigrams(transcript);
  if (said.size < ECHO_MIN_TRIGRAMS) {
    return false;
  }
  for (const line of spokenLines) {
    const spoken = trigrams(line);
    let shared = 0;
    for (const g of said) {
      if (spoken.has(g)) {
        shared += 1;
      }
    }
    if (shared / said.size >= ECHO_OVERLAP && shared / spoken.size >= ECHO_LINE_COVERAGE) {
      return true;
    }
  }
  return false;
}
