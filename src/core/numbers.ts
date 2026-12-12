import {
  AMBIGUOUS_HUNDRED,
  AMBIGUOUS_WORDS,
  CONNECTOR_WORDS,
  CRORE,
  DEVANAGARI_UNITS,
  ENGLISH_ONES,
  ENGLISH_ONES_DEVANAGARI,
  ENGLISH_TENS,
  ENGLISH_TENS_DEVANAGARI,
  FRACTION_WORDS,
  FRACTIONAL_UNITS,
  type FractionOp,
  HUNDRED,
  LAKH,
  LATIN_UNITS,
  MULTIPLIER_WORDS,
  THOUSAND,
} from "./numbers-lexicon";
import type { Lang } from "./types";

type Classified =
  | { kind: "unit"; value: number; english: boolean; tens: boolean }
  | { kind: "digits"; value: number }
  | { kind: "mult"; value: number }
  | { kind: "frac"; op: FractionOp }
  | { kind: "conn" }
  | { kind: "break" }
  | { kind: "word" };

type LexEntry = Exclude<Classified, { kind: "digits" | "conn" | "break" | "word" }>;

/** A number found in text, with the token range it came from (end exclusive). */
export interface NumberSpan {
  value: number;
  start: number;
  end: number;
}

export interface ParsedText {
  tokens: string[];
  numbers: NumberSpan[];
}

const ZERO_WIDTH_RE = /[\u200B-\u200D\uFEFF]/g;
// Typed "छ:" uses an ASCII colon where the visarga belongs.
const COLON_VISARGA_RE = /(?<=[\u0900-\u097F]):/g;
const DEVANAGARI_DIGIT_RE = /[०-९]/g;
const FULLWIDTH_DIGIT_RE = /[０-９]/g;
const FULLWIDTH_ZERO = 0xff10;
const CURRENCY_RE = /[₹$]/g;
const SLASH_DASH_RE = /\/-/g;
const DIGIT_GROUP_RE = /\d{1,3}(?:,\d{2})*,\d{3}(?!\d)|\d{1,3}(?:,\d{3})+(?!\d)/g;
const COMMA_RE = /,/g;
const WORD_HYPHEN_RE = /(?<=[\p{L}\p{M}])-(?=[\p{L}\p{M}])/gu;
const TOKEN_RE = /\d+(?:\.\d+)?|[\p{L}\p{M}]+|[^\s\p{L}\p{M}\d]+/gu;
const DIGIT_START_RE = /^\d/;
const DEVANAGARI_RE = /[\u0900-\u097F]/;
const LETTER_RE = /[\p{L}\p{M}]/u;

const NUKTA_RE = /\u093C/g;
const NASAL_CLUSTER_RE = /[ङञणनम]\u094D(?=[क-ह])/g;
const NASAL_MARK_RE = /[\u0901\u0902\u0903\u093D]/g;
const DOUBLE_CONSONANT_RE = /([क-ह])\u094D\1/g;
const LONG_I_SIGN_RE = /\u0940/g;
const LONG_U_SIGN_RE = /\u0942/g;
const LONG_I_RE = /\u0908/g;
const LONG_U_RE = /\u090A/g;

const LATIN_W_RE = /w/g;
const LATIN_Z_RE = /z/g;
const LATIN_Q_RE = /q/g;
const LATIN_EE_RE = /ee/g;
const LATIN_OO_RE = /oo/g;
const LATIN_DIGRAPH_DOUBLE_RE = /(ch|th|dh|kh|ph|bh|gh|sh)\1/g;
const LATIN_DOUBLE_RE = /(.)\1+/g;

const DEVANAGARI_ZERO = 0x0966;
const FLOAT_EPSILON = 1e-9;
const DECIMAL_BASE = 10;
const SHORTHAND_MIN_TAIL = 10;
const HALF = 0.5;
const QUARTER = 0.25;
const FRACTION_ADD: Record<FractionOp, number> = { saadhe: HALF, sawa: QUARTER, paune: -QUARTER };
const FRACTION_ALONE: Record<FractionOp, number> = { saadhe: 1 + HALF, sawa: 1 + QUARTER, paune: 1 - QUARTER };

function devanagariKey(s: string): string {
  return s
    .normalize("NFD")
    .replace(NUKTA_RE, "")
    .replace(NASAL_CLUSTER_RE, "")
    .replace(NASAL_MARK_RE, "")
    .replace(DOUBLE_CONSONANT_RE, "$1")
    .replace(LONG_I_SIGN_RE, "\u093F")
    .replace(LONG_U_SIGN_RE, "\u0941")
    .replace(LONG_I_RE, "\u0907")
    .replace(LONG_U_RE, "\u0909")
    .normalize("NFC");
}

function latinKey(s: string): string {
  return s
    .toLowerCase()
    .replace(LATIN_W_RE, "v")
    .replace(LATIN_Z_RE, "j")
    .replace(LATIN_Q_RE, "k")
    .replace(LATIN_EE_RE, "i")
    .replace(LATIN_OO_RE, "u")
    .replace(LATIN_DIGRAPH_DOUBLE_RE, "$1")
    .replace(LATIN_DOUBLE_RE, "$1");
}

/** Spelling-insensitive lookup key for a word in either script. */
export function wordKey(word: string): string {
  return DEVANAGARI_RE.test(word) ? devanagariKey(word) : latinKey(word);
}

interface Lexicon {
  map: Map<string, LexEntry>;
  /** Keys that two different spellings claimed with different meanings. */
  collisions: string[];
}

function sameEntry(a: LexEntry, b: LexEntry): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

function buildLexicon(): Lexicon {
  const map = new Map<string, LexEntry>();
  const collisions: string[] = [];
  const add = (word: string, entry: LexEntry) => {
    const key = wordKey(word);
    const prev = map.get(key);
    if (prev && !sameEntry(prev, entry)) {
      collisions.push(`${word} → ${key}`);
      return;
    }
    map.set(key, entry);
  };
  for (const [value, words] of DEVANAGARI_UNITS.entries()) {
    for (const w of words) {
      add(w, { kind: "unit", value, english: false, tens: false });
    }
  }
  for (const [value, words] of LATIN_UNITS.entries()) {
    for (const w of words) {
      add(w, { kind: "unit", value, english: false, tens: false });
    }
  }
  for (const [value, w] of ENGLISH_ONES.entries()) {
    add(w, { kind: "unit", value, english: true, tens: false });
  }
  for (const [w, value] of Object.entries(ENGLISH_TENS)) {
    add(w, { kind: "unit", value, english: true, tens: true });
  }
  for (const [value, words] of ENGLISH_ONES_DEVANAGARI.entries()) {
    for (const w of words) {
      add(w, { kind: "unit", value, english: true, tens: false });
    }
  }
  for (const [w, value] of Object.entries(ENGLISH_TENS_DEVANAGARI)) {
    add(w, { kind: "unit", value, english: true, tens: true });
  }
  for (const [w, value] of Object.entries(FRACTIONAL_UNITS)) {
    add(w, { kind: "unit", value, english: false, tens: false });
  }
  for (const [value, words] of Object.entries(MULTIPLIER_WORDS)) {
    for (const w of words) {
      add(w, { kind: "mult", value: Number(value) });
    }
  }
  for (const w of AMBIGUOUS_HUNDRED) {
    add(w, { kind: "mult", value: HUNDRED });
  }
  for (const [op, words] of Object.entries(FRACTION_WORDS)) {
    for (const w of words) {
      add(w, { kind: "frac", op: op as FractionOp });
    }
  }
  return { map, collisions };
}

const LEXICON = buildLexicon();

/** Exposed for tests: spellings whose normalised key clashed with another number. */
export const LEXICON_COLLISIONS: readonly string[] = LEXICON.collisions;

const AMBIGUOUS = new Set(AMBIGUOUS_WORDS);
const ENGLISH_COLLISIONS = new Set(["at", "sat", "tin", "ego", "bees", "bara"]);
const VAGUE_QUANTIFIERS = new Set(["कुछ", "कई", "किछु", "कुछो", "few", "some", "several", "many", "couple"]);
const CONNECTORS = new Set(CONNECTOR_WORDS);

function normalise(text: string): string {
  return text
    .replace(ZERO_WIDTH_RE, "")
    .replace(COLON_VISARGA_RE, "\u0903")
    .replace(DEVANAGARI_DIGIT_RE, (d) => String(d.charCodeAt(0) - DEVANAGARI_ZERO))
    .replace(FULLWIDTH_DIGIT_RE, (d) => String(d.charCodeAt(0) - FULLWIDTH_ZERO))
    .replace(CURRENCY_RE, " ")
    .replace(SLASH_DASH_RE, " ")
    .replace(DIGIT_GROUP_RE, (m) => m.replace(COMMA_RE, ""))
    .replace(WORD_HYPHEN_RE, " ")
    .toLowerCase();
}

export function tokenize(text: string): string[] {
  return normalise(text).match(TOKEN_RE) ?? [];
}

function classifyOne(token: string): Classified {
  if (DIGIT_START_RE.test(token)) {
    return { kind: "digits", value: Number.parseFloat(token) };
  }
  if (CONNECTORS.has(token)) {
    return { kind: "conn" };
  }
  const entry = LEXICON.map.get(wordKey(token));
  if (entry) {
    return entry;
  }
  const isLetters = LETTER_RE.test(token[0] ?? "");
  return isLetters ? { kind: "word" } : { kind: "break" };
}

function isNumberKind(c: Classified | undefined): boolean {
  return c !== undefined && (c.kind === "unit" || c.kind === "digits" || c.kind === "mult" || c.kind === "frac");
}

/** "do" (give), "say": numbers only when they sit next to another number. */
function resolveAmbiguous(tokens: string[], classes: Classified[]): Classified[] {
  const out = [...classes];
  for (const [i, token] of tokens.entries()) {
    const kind = classes[i]?.kind;
    const nearby = [i - 1, i + 1];
    if (kind === "mult" && VAGUE_QUANTIFIERS.has(tokens[i - 1] ?? "")) {
      out[i] = { kind: "word" };
      continue;
    }
    if (ENGLISH_COLLISIONS.has(token) && !nearby.some((j) => classes[j]?.kind === "mult")) {
      out[i] = { kind: "word" };
      continue;
    }
    if (tokens.length > 1 && AMBIGUOUS.has(token) && isNumberKind(classes[i])) {
      const neighbourIsNumber = nearby.some((j) => isNumberKind(classes[j]) && !AMBIGUOUS.has(tokens[j] ?? ""));
      if (!neighbourIsNumber) out[i] = { kind: "word" };
    }
  }
  return out;
}

const HEARD_AS_HUNDRED = "से";
const SINGLE_DIGIT_LIMIT = 10;
const ROUND_TENS_FROM = 20;

/**
 * Recognisers write the Maithili hundred "सय" as "से", which is also the word
 * for "from". It is read as hundred only inside a figure: after a single digit
 * that follows a thousand ("हजार छह से"), or between a single digit and a
 * two-digit word of twenty or more ("आठ से सत्तर"). "आठ से बारह हफ्ते" stays a range.
 */
function resolveHeardHundred(tokens: string[], classes: Classified[]): Classified[] {
  const out = [...classes];
  for (const [i, token] of tokens.entries()) {
    const digit = classes[i - 1];
    if (token !== HEARD_AS_HUNDRED || digit?.kind !== "unit" || digit.value < 1 || digit.value >= SINGLE_DIGIT_LIMIT) {
      continue;
    }
    const before = classes[i - 2];
    const next = classes[i + 1];
    const afterThousand = before?.kind === "mult" && before.value >= THOUSAND;
    const beforeTens = next?.kind === "unit" && next.value >= ROUND_TENS_FROM && next.value < HUNDRED;
    if (afterThousand || beforeTens) {
      out[i] = { kind: "mult", value: HUNDRED };
    }
  }
  return out;
}

interface Piece extends NumberSpan {
  digits: boolean;
  /** Bare value under 100 with no multiplier ("eight"). */
  plain: boolean;
  /** "X hundred" with no thousand part ("six hundred"). */
  hundredForm: boolean;
}

function cleanFloat(v: number): number {
  const r = Math.round(v);
  return Math.abs(v - r) < FLOAT_EPSILON ? r : v;
}

/** Indian-system accumulator for one unbroken run of number tokens. */
class RunParser {
  readonly pieces: Piece[] = [];
  private total = 0;
  private current = 0;
  private curSet = false;
  private curStart = 0;
  private hasHundred = false;
  private minMult = Number.POSITIVE_INFINITY;
  private lastEnglishTens = false;
  private frac: FractionOp | null = null;
  private start = 0;
  private end = 0;
  private digits = false;
  private any = false;

  feed(c: Classified, i: number): void {
    if (c.kind === "unit") {
      this.unit(c.value, c.english && c.tens, c.english, i);
    } else if (c.kind === "digits") {
      this.digitToken(c.value, i);
    } else if (c.kind === "mult") {
      this.mult(c.value, i);
    } else if (c.kind === "frac") {
      this.fraction(c.op, i);
    }
  }

  private begin(i: number): void {
    if (!(this.any || this.frac)) {
      this.start = i;
    }
    this.any = true;
  }

  private applyFrac(v: number): number {
    if (this.frac === null) {
      return v;
    }
    const out = v + FRACTION_ADD[this.frac];
    this.frac = null;
    return out;
  }

  private setCurrent(v: number, i: number): void {
    this.begin(i);
    this.current = v;
    this.curSet = true;
    this.curStart = i;
    this.end = i + 1;
  }

  private unit(raw: number, isEnglishTens: boolean, english: boolean, i: number): void {
    const v = this.applyFrac(raw);
    const composesEnglish = this.curSet && this.lastEnglishTens && english && raw < DECIMAL_BASE;
    const fillsHundred = this.curSet && this.hasHundred && this.current % HUNDRED === 0 && v < HUNDRED;
    if (composesEnglish || fillsHundred) {
      this.current += v;
      this.end = i + 1;
      this.lastEnglishTens = composesEnglish ? false : isEnglishTens;
      return;
    }
    if (this.curSet) {
      this.flush();
    }
    this.setCurrent(v, i);
    this.lastEnglishTens = isEnglishTens;
  }

  private digitToken(raw: number, i: number): void {
    const v = this.applyFrac(raw);
    const joinsAfterMultiplier = this.any && !this.curSet && v < this.minMult;
    const fillsHundred = this.curSet && this.hasHundred && this.current % HUNDRED === 0 && v < HUNDRED;
    if (fillsHundred) {
      this.current += v;
      this.end = i + 1;
    } else if (joinsAfterMultiplier || !this.any) {
      this.setCurrent(v, i);
    } else {
      this.flush();
      this.setCurrent(v, i);
    }
    this.digits = true;
    this.lastEnglishTens = false;
  }

  private mult(m: number, i: number): void {
    if (this.frac !== null && !this.curSet) {
      const base = FRACTION_ALONE[this.frac];
      this.frac = null;
      this.setCurrent(base, i);
    }
    if (m === HUNDRED) {
      this.hundred(i);
    } else {
      this.bigMultiplier(m, i);
    }
    this.lastEnglishTens = false;
  }

  private hundred(i: number): void {
    if (this.curSet && (this.hasHundred || this.current >= HUNDRED)) {
      this.flush();
    }
    if (!this.curSet) {
      this.setCurrent(1, i);
    }
    this.current *= HUNDRED;
    this.hasHundred = true;
    this.end = i + 1;
  }

  private bigMultiplier(m: number, i: number): void {
    const base = this.curSet ? this.current : 1;
    const baseStart = this.curSet ? this.curStart : i;
    if (m >= this.minMult) {
      // "चालीस हज़ार अड़तीस हज़ार": a second thousand-level group starts a new number.
      this.emit(this.total, baseStart);
      this.resetAll();
      this.start = baseStart;
      this.any = true;
    }
    this.begin(i);
    this.total += base * m;
    this.minMult = m;
    this.current = 0;
    this.curSet = false;
    this.hasHundred = false;
    this.end = i + 1;
  }

  private fraction(op: FractionOp, i: number): void {
    if (this.curSet) {
      this.flush();
    }
    if (!this.any) {
      this.start = i;
    }
    this.frac = op;
  }

  private emit(value: number, end: number): void {
    this.pieces.push({
      value: cleanFloat(value),
      start: this.start,
      end,
      digits: this.digits,
      plain: this.total === 0 && !this.hasHundred && value < HUNDRED,
      hundredForm: this.total === 0 && this.hasHundred,
    });
  }

  private resetAll(): void {
    this.total = 0;
    this.current = 0;
    this.curSet = false;
    this.hasHundred = false;
    this.minMult = Number.POSITIVE_INFINITY;
    this.lastEnglishTens = false;
    this.frac = null;
    this.digits = false;
    this.any = false;
  }

  flush(): void {
    if (this.any) {
      this.emit(this.total + (this.curSet ? this.current : 0), this.end);
    }
    this.resetAll();
  }
}

/** Spoken shorthand: "eight seventy" → 870, "thirty eight six hundred" → 38600. */
/**
 * "पैंतालीस हज़ार दो चालीस": after a thousand, a lone digit followed by a
 * two-digit word is the hundreds said short, as "eight seventy" is 870.
 */
function mergeAfterThousand(a: Piece, b: Piece): Piece | null {
  const digit = a.value % THOUSAND;
  const shortHundreds =
    !(a.digits || b.digits) && a.value >= THOUSAND && Number.isInteger(a.value) && digit >= 1 && digit < DECIMAL_BASE;
  if (!(shortHundreds && b.plain && b.value >= SHORTHAND_MIN_TAIL && b.start === a.end)) {
    return null;
  }
  return {
    value: a.value - digit + digit * HUNDRED + b.value,
    start: a.start,
    end: b.end,
    digits: false,
    plain: false,
    hundredForm: false,
  };
}

function mergeShorthand(a: Piece, b: Piece): Piece | null {
  const afterThousand = mergeAfterThousand(a, b);
  if (afterThousand) {
    return afterThousand;
  }
  const eligible = !(a.digits || b.digits) && a.plain && a.value >= 1 && Number.isInteger(a.value) && b.start === a.end;
  if (!eligible) {
    return null;
  }
  const join = (value: number): Piece => ({
    value,
    start: a.start,
    end: b.end,
    digits: false,
    plain: false,
    hundredForm: false,
  });
  if (b.plain && b.value >= SHORTHAND_MIN_TAIL && b.value !== a.value) {
    return join(a.value * HUNDRED + b.value);
  }
  if (b.hundredForm && b.value < THOUSAND) {
    return join(a.value * THOUSAND + b.value);
  }
  return null;
}

function mergePieces(pieces: Piece[]): Piece[] {
  const out: Piece[] = [];
  for (const p of pieces) {
    const last = out.at(-1);
    const merged = last ? mergeShorthand(last, p) : null;
    if (merged) {
      out[out.length - 1] = merged;
    } else {
      out.push(p);
    }
  }
  return out;
}

export function parseNumbersDetailed(text: string): ParsedText {
  const tokens = tokenize(text);
  const classes = resolveHeardHundred(tokens, resolveAmbiguous(tokens, tokens.map(classifyOne)));
  const numbers: NumberSpan[] = [];
  let run = new RunParser();
  const closeRun = () => {
    run.flush();
    for (const p of mergePieces(run.pieces)) {
      numbers.push({ value: p.value, start: p.start, end: p.end });
    }
    run = new RunParser();
  };
  for (const [i, c] of classes.entries()) {
    if (c.kind === "word" || c.kind === "break") {
      closeRun();
    } else {
      run.feed(c, i);
    }
  }
  closeRun();
  return { tokens, numbers };
}

/** Every number mentioned in the text, in order. */
export function parseNumbers(text: string): number[] {
  return parseNumbersDetailed(text).numbers.map((n) => n.value);
}

const UNIT_OVERRIDES: Record<Lang, Partial<Record<number, string>>> = {
  hi: {},
  bho: { 2: "दू", 6: "छव" },
  mai: { 2: "दू", 70: "सत्तरि" },
};
const HUNDRED_WORD: Record<Lang, string> = { hi: "सौ", bho: "सौ", mai: "सय" };
const THOUSAND_WORD = "हज़ार";
const LAKH_WORD = "लाख";
const CRORE_WORD = "करोड़";

function unitWord(n: number, lang: Lang): string {
  return UNIT_OVERRIDES[lang][n] ?? DEVANAGARI_UNITS[n]?.[0] ?? String(n);
}

/** Devanagari words for a whole number, for speaking it aloud. */
export function numberToWords(n: number, lang: Lang): string {
  if (!Number.isFinite(n) || n < 0) {
    throw new Error(`numberToWords: expected a non-negative number, got ${n}`);
  }
  let rest = Math.round(n);
  if (rest === 0) {
    return unitWord(0, lang);
  }
  const parts: string[] = [];
  const groups: [number, string][] = [
    [CRORE, CRORE_WORD],
    [LAKH, LAKH_WORD],
    [THOUSAND, THOUSAND_WORD],
    [HUNDRED, HUNDRED_WORD[lang]],
  ];
  for (const [size, word] of groups) {
    const count = Math.floor(rest / size);
    if (count > 0) {
      parts.push(`${size === CRORE ? numberToWords(count, lang) : unitWord(count, lang)} ${word}`);
      rest %= size;
    }
  }
  if (rest > 0) {
    parts.push(unitWord(rest, lang));
  }
  return parts.join(" ");
}
