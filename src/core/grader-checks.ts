// Clause-aware checks behind gradeDeterministic: negation, several candidates,
// wrong units, weekdays, insurance contradictions and echo of Samjha's own lines.
import { ALTERNATION_WORDS, CLEARED_RE, DAY_RES, DEATH_STRIP_RE, PARTIAL_CLEAR_RE } from "./grader-patterns";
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
// "if / when" opens a condition of its own: "पचास रुपये लगेगा अगर किस्त नहीं भरी" does not deny the fifty.
const CLAUSE_WORDS: ReadonlySet<string> = new Set([
  "लेकिन", "बाकिर", "मगर", "मुदा", "but", "lekin", "magar", "bakir",
  "अगर", "यदि", "जदि", "जब", "जौं", "जँ", "if", "agar", "jab", "when",
]);
/** A closing "ना / न" is a tag ("…देना है ना?"), not a denial. "नहीं" never is. */
const TAG_NEGATORS: ReadonlySet<string> = new Set(["ना", "न", "na"]);
const LIST_CONNECTORS: ReadonlySet<string> = new Set(["और", "आ", "aur", "and", "&", "फिर", "phir"]);
const LETTER_OR_DIGIT_RE = /^[\p{L}\p{M}\p{N}]/u;

const TIME_UNITS: ReadonlySet<string> = new Set([
  "मिनट", "minute", "minutes", "घंटा", "घंटे", "घण्टा", "ghanta", "ghante", "hour", "hours", "सेकंड", "second", "seconds",
  "दिन", "din", "day", "days", "महीना", "महीने", "महीनों", "महिना", "महिने", "mahina", "mahine", "month", "months",
  "साल", "बरस", "saal", "sal", "year", "years", "बजे", "baje",
]);
const MONEY_UNITS: ReadonlySet<string> = new Set([
  "रुपया", "रुपये", "रुपए", "रुपैया", "टाका", "rupaya", "rupaye", "rupees", "rupee", "rs",
]);
const WEEKLY_RE = /हर\s*(?:हफ्त|हफ़्त|हप्त|सप्ताह)|प्रति\s*(?:सप्ताह|हफ्त)|\b(?:per|every|each|a)\s+week\b|\bweekly\b|har\s*haft/iu;
const MONTHLY_RE = /हर\s*मही|महीने\s*(?:में|का|के)|महीना\s*में|प्रति\s*माह|\b(?:per|every|each|a)\s+month\b|\bmonthly\b|har\s*mahi/iu;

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

/** Token positions of the figures in a clause, so a negator can be tied to the right one. */
export interface FigureMarks {
  /** Where each figure starts. */
  starts: ReadonlySet<number>;
  /** Where each figure ends (its last token). */
  ends: ReadonlySet<number>;
}

const NO_FIGURES: FigureMarks = { starts: new Set(), ends: new Set() };

function isTag(c: Clauses, j: number, figures: FigureMarks): boolean {
  const closesClause = c.ids[j + 1] !== c.ids[j];
  // "870 ना" straight after a figure can still be a denial; after any other word it is a tag.
  return TAG_NEGATORS.has(c.tokens[j] ?? "") && closesClause && !figures.ends.has(j - 1);
}

/**
 * A negator later in the same clause, not part of "otherwise" or a comparison,
 * not a closing tag, and not belonging to another figure that comes first
 * ("38,600 ही मिलेगा, पूरा 40,000 नहीं" denies the forty thousand).
 */
export function negatedAfter(c: Clauses, index: number, figures: FigureMarks = NO_FIGURES): boolean {
  const clause = c.ids[index];
  for (let j = index + 1; j < c.tokens.length && c.ids[j] === clause; j++) {
    const t = c.tokens[j] ?? "";
    if (COMPARATIVES.has(t) || figures.starts.has(j)) {
      return false;
    }
    if (t === "not" && (figures.starts.has(j + 1) || isWeekday(c.tokens[j + 1] ?? ""))) {
      return false;
    }
    if (NEGATORS.has(t) && !OTHERWISE.has(c.tokens[j + 1] ?? "") && !isTag(c, j, figures)) {
      return true;
    }
  }
  return false;
}

function isWeekday(token: string): boolean {
  return Object.values(DAY_RES).some((day) => day.test(token));
}

function directlyNegated(c: Clauses, index: number): boolean {
  return c.tokens[index - 1] === "not";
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
  /** She named a weekday, and it is not the loan's. */
  otherDay?: boolean;
}

const MARKER_WINDOW = 2;

const WEEK_UNITS: ReadonlySet<string> = new Set(["हफ्ता", "हफ्ते", "हफ़्ता", "हफ़्ते", "हप्ता", "सप्ताह", "hafta", "hafte", "week", "weeks"]);
/** Units that make a figure something other than rupees: fifty paise or fifty percent is not ₹50. */
const NOT_RUPEES: ReadonlySet<string> = new Set([
  "पैसा", "पैसे", "paisa", "paise", "परसेंट", "प्रतिशत", "फीसदी", "फ़ीसदी", "percent", "%",
]);
const DAILY_RE = /हर\s*(?:दिन|रोज)|रोज़?ाना|(?:^|\s)रोज़?(?:\s|$)|प्रति\s*दिन|\b(?:per|every|each|a)\s+day\b|\bdaily\b|har\s*(?:din|roz)|(?:^|\s)roz(?:\s|$)/iu;
/** A bare period word right after "रुपये" makes the figure a rate: "50 रुपये महीना", "870 रुपये रोज". */
const RATE_AFTER_RUPEES: ReadonlySet<string> = new Set([
  "महीना", "महीने", "महिना", "महिने", "mahina", "mahine", "month", "रोज", "रोज़", "roz",
]);

function wrongUnit(factId: FactId, c: Clauses, span: NumberSpan): boolean {
  const next = c.tokens[span.end] ?? "";
  if (factId === "weeks") {
    return TIME_UNITS.has(next) || MONEY_UNITS.has(next);
  }
  // Every other figure is an amount of rupees: a count of weeks, paise or a percentage is not.
  if (TIME_UNITS.has(next) || WEEK_UNITS.has(next) || NOT_RUPEES.has(next)) {
    return true;
  }
  const afterRupees = MONEY_UNITS.has(next) ? (c.tokens[span.end + 1] ?? "") : "";
  if (RATE_AFTER_RUPEES.has(afterRupees)) {
    return true;
  }
  if ((factId === "total" || factId === "cash_in_hand") && WEEK_UNITS.has(afterRupees)) {
    return true;
  }
  // "45240 हर हफ्ते" / "हर महीने 870": a rate word right beside the figure changes what it means.
  // "रुपये" between the figure and the rate word does not put it out of reach.
  const reach = MONEY_UNITS.has(next) ? MARKER_WINDOW + 1 : MARKER_WINDOW;
  const near = c.tokens.slice(Math.max(0, span.start - MARKER_WINDOW), span.end + reach).join(" ");
  if (factId === "total" || factId === "cash_in_hand") {
    return WEEKLY_RE.test(near) || MONTHLY_RE.test(near) || DAILY_RE.test(near);
  }
  if (factId === "penalty") {
    return DAILY_RE.test(near) || MONTHLY_RE.test(near);
  }
  return factId === "instalment" && (MONTHLY_RE.test(near) || DAILY_RE.test(near));
}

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

/**
 * A figure that counts something else is not a rival answer: "तीन दिन में मना
 * कर सकती हूँ" beside a rupee amount, or "बारह महीने" beside a count of weeks.
 */
function countsSomethingElse(input: NumericInput, span: NumberSpan): boolean {
  const next = input.clauses.tokens[span.end] ?? "";
  if (input.factId === "weeks") {
    return TIME_UNITS.has(next);
  }
  return TIME_UNITS.has(next) || WEEK_UNITS.has(next);
}

function otherNumberProblem(input: NumericInput, valid: NumberSpan[]): string | null {
  // "लगभग 38500 या 38900": a hedge makes both count as the figure, but two figures is still a guess.
  for (const a of valid) {
    const rival = valid.find((b) => b.value !== a.value && offersAlternative(input.clauses, a, b));
    if (rival) {
      return `offers alternatives (${rival.value})`;
    }
  }
  const others = input.spans.filter((s) => !(input.isTarget(s.value) || countsSomethingElse(input, s) || directlyNegated(input.clauses, s.start)));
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

const MINUS_WORDS: ReadonlySet<string> = new Set(["माइनस", "minus"]);
/** A run of punctuation ending in a minus sign: "-", "(-", "₹−" once the currency is dropped. */
const MINUS_SIGN_RE = /^[^\p{L}\p{M}\p{N}]*[-−–]$/u;

/**
 * "-38600" is not ₹38,600. A minus after a figure ("40000 - 1400") is a sum,
 * and one after a word ("मंगलवार - 870") is a pause, so neither signs the figure.
 */
function signed(c: Clauses, span: NumberSpan): boolean {
  const minus = c.tokens[span.start - 1] ?? "";
  if (!(MINUS_SIGN_RE.test(minus) || MINUS_WORDS.has(minus))) {
    return false;
  }
  const before = c.tokens[span.start - 2];
  return before === undefined || isPunctuation(before);
}

/** A figure followed by a unit of time or weeks ("बावन हफ्ते") counts that, not rupees. */
export function countsTime(tokens: readonly string[], span: NumberSpan): boolean {
  const next = tokens[span.end] ?? "";
  return TIME_UNITS.has(next) || WEEK_UNITS.has(next);
}

/** R-GRADE-2/3: one candidate for the quantity, in the right unit, not negated. */
export function analyseNumeric(input: NumericInput): CheckResult {
  const figures: FigureMarks = {
    starts: new Set(input.spans.map((s) => s.start)),
    ends: new Set(input.spans.map((s) => s.end - 1)),
  };
  const valid = input.spans.filter(
    (s) => input.isTarget(s.value) && !wrongUnit(input.factId, input.clauses, s) && !signed(input.clauses, s),
  );
  if (valid.length === 0) {
    return { found: false, contradicted: false, rejected: null };
  }
  if (valid.some((s) => directlyNegated(input.clauses, s.start) || negatedAfter(input.clauses, s.end - 1, figures))) {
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
      if (!directlyNegated(c, i) && !negatedAfter(c, i)) {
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
  return { found: positive.has(day), contradicted: false, rejected: null, otherDay: positive.size > 0 && !positive.has(day) };
}

const NEG_WORD_RE =
  /(?<![\p{L}\p{M}])(?:नहीं|नही|ना|न|नहि|नै|नइखे|मत|nahi|nahin|nai|na|not|no|mat|never|won'?t|don'?t)(?![\p{L}\p{M}])/iu;
const GOD_FORBID_RE = /भगवान\s*(?:न|ना|नहि)\s*\S+|god\s*forbid/giu;
const INSURER_RE = /बीमा|इंश्योरेंस|इन्श्योरेंस|कंपनी|कम्पनी|bima|beema|insurance|insurer|company/iu;
const PAY_VERB_RE =
  /(?<![\p{L}\p{M}])(?:भर|दे|दी|चुका|लौटा|bhar\w*|de(?:ga|gi|na|ni|nge)?(?![\p{L}])|dena|chuka\w*|lauta\w*|pay\w*)/iu;
const LOAN_RE = /लोन|कर्ज|कर्जा|क़र्ज़|उधार|loan|karz|karja|udhar/iu;
/** "बीमा कंपनी को पैसा देना पड़ेगा": the insurer is being paid, not paying. */
const PAID_TO_INSURER_RE = /(?:बीमा|इंश्योरेंस|इन्श्योरेंस|कंपनी|कम्पनी|bima|beema|insurance|insurer|company)\S*\s*(?:वाल\S*\s*)?(?:को|के\s*पास|ko)(?![\p{L}\p{M}])/iu;
/** "साफ करना पड़ेगा / भरे के पड़ी / देना होगा": something she or the family must do. */
const MUST_RE = /(?:करना|करने|करे|भरना|भरने|भरे|देना|देने|देवे|चुकाना|चुकाने|लौटाना)\s*(?:के\s*)?(?:पड़\S*|परी|परत|होगा|होई|होयत)|(?:karna|bharna|dena|chukana)\s*(?:pad\w*|hoga)|must\s+(?:pay|clear)|have\s+to\s+(?:pay|clear)/iu;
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

const CLOSING_TAG_RE = /\s(?:ना|न|na)\s*$/iu;

function readInsuranceClause(raw: string): ClauseReading {
  // A closing "ना" is a tag ("…माफ हो जाएगा ना?"), not a denial.
  // Death first: "भगवान न करे कुछ हो जाए" is one phrase for it, and stripping the prayer first would leave "कुछ".
  const clause = raw.replace(DEATH_STRIP_RE, " ").replace(GOD_FORBID_RE, " ").replace(CLOSING_TAG_RE, " ");
  const neg = NEG_WORD_RE.test(clause);
  const pays = PAY_VERB_RE.test(clause);
  const family = FAMILY_RE.test(clause);
  const must = MUST_RE.test(clause);
  if (family && pays) {
    return neg ? "positive" : "contradiction";
  }
  if (PAID_TO_INSURER_RE.test(clause) && pays) {
    return neg ? null : "contradiction";
  }
  if (PARTIAL_CLEAR_RE.test(clause)) {
    // "आधा लोन माफ": the rest still falls on her family.
    return "contradiction";
  }
  if (CLEARED_RE.test(clause)) {
    // "लोन साफ करना पड़ेगा" is a duty to clear it, the opposite of it being cleared for her.
    const cleared = neg ? "contradiction" : "positive";
    return must && !neg ? "contradiction" : cleared;
  }
  if (INSURER_RE.test(clause) && neg) {
    return "contradiction";
  }
  if (INSURER_RE.test(clause) && pays) {
    return "positive";
  }
  if (LOAN_RE.test(clause) && pays) {
    // "लोन नहीं भरना पड़ेगा" with nobody named still says the debt ends.
    return neg ? "positive" : "contradiction";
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
