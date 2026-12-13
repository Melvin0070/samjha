import { DEATH_RE } from "./grader-patterns";
import { SEED_LOAN } from "./loan";
import { numberToWords, parseNumbersDetailed } from "./numbers";
import { noInsuranceText } from "./signing-lines";
import { clauseAnswer, clauseLineEnglish, clauseLineText, inCadence, isClauseFact, isMonthly } from "./check-facts";
import { derived, ENGLISH, HALF_QUESTION, LINES, type LineCtx, lineCtx, REEXPLAIN, type ReexplainKey } from "./script-text";
import { FACT_ORDER, type FactId, type Lang, type Loan } from "./types";

export const LINE_IDS: readonly string[] = [
  "greeting",
  ...FACT_ORDER.map((f) => `explain.${f}`),
  ...FACT_ORDER.map((f) => `ask.${f}`),
  "pass",
  "speak_up",
  "come_closer",
  "only_you",
  "branch_review",
  "all_passed",
  "ask_again",
  "own_words",
  "say_again",
  "ask_half.instalment.day",
  "ask_half.instalment.amount",
];

const VARIANT_COUNT = 2;

export function lineTextFor(lang: Lang, lineId: string, loan: Loan): string {
  const clause = clauseLineText(lang, lineId, loan);
  if (clause !== null) {
    return clause;
  }
  const line = LINES[lang][lineId];
  if (!line) {
    throw new Error(`Unknown script line "${lineId}"`);
  }
  return inCadence(line(lineCtx(lang, loan)), loan);
}

/** Fixed line for the seed loan; pre-rendered audio is generated from this text. */
export function lineText(lang: Lang, lineId: string): string {
  return lineTextFor(lang, lineId, SEED_LOAN);
}

export function lineEnglish(lineId: string, loan: Loan = SEED_LOAN): string {
  const clause = clauseLineEnglish(lineId, loan);
  if (clause !== null) {
    return clause;
  }
  const line = ENGLISH[lineId];
  if (!line) {
    throw new Error(`Unknown script line "${lineId}"`);
  }
  return inCadence(line(loan), loan);
}

/** The half of the instalment fact still owed, when exactly one is. */
function owedHalf(factId: FactId, owed: readonly string[]): "day" | "amount" | null {
  if (factId !== "instalment" || owed.length !== 1) {
    return null;
  }
  const half = owed[0];
  return half === "day" || half === "amount" ? half : null;
}

/** The question to ask for a fact, narrowed to the owed half when one half has passed. */
export function askLineId(factId: FactId, owed: readonly string[]): string {
  const half = owedHalf(factId, owed);
  return half ? `ask_half.instalment.${half}` : `ask.${factId}`;
}

/**
 * The variant for this attempt. A monthly loan skips a variant that speaks of the
 * month's share of a weekly figure, since it has no weekly figure.
 */
function pickVariant(variants: readonly [(c: LineCtx) => string, (c: LineCtx) => string], attempt: number, ctx: LineCtx): string {
  const index = (Math.max(attempt, 1) - 1) % VARIANT_COUNT;
  const usable = variants.filter((v) => !(isMonthly(ctx.loan) && v(ctx).includes(ctx.w(derived(ctx.loan).monthly))));
  const pool = usable.length > 0 ? usable : variants;
  const chosen = pool[index % pool.length] ?? variants[0];
  return chosen(ctx);
}

/** R-FAIL-1: a different explanation per attempt, ending by asking again. */
export function cannedReexplain(
  factId: FactId,
  lang: Lang,
  attempt: number,
  owed: string[],
  loan: Loan,
): string {
  if (isClauseFact(factId)) {
    // A clause has one approved explanation; it is said again before the question.
    return `${lineTextFor(lang, `explain.${factId}`, loan)} ${lineTextFor(lang, `ask.${factId}`, loan)}`;
  }
  const half = owedHalf(factId, owed);
  const key: ReexplainKey = half ? `instalment.${half}` : factId;
  const variants = REEXPLAIN[lang][key];
  const ctx = lineCtx(lang, loan);
  const explanation = inCadence(pickVariant(variants, attempt, ctx), loan);
  const question = half ? inCadence(HALF_QUESTION[lang][half], loan) : lineTextFor(lang, `ask.${factId}`, loan);
  return `${explanation} ${question}`;
}

export function cannedReexplainEnglish(factId: FactId, attempt: number, owed: readonly string[]): string {
  const part = owed.length > 0 ? ` (${owed.join(", ")})` : "";
  return `Explained ${factId}${part} again in a different way (attempt ${attempt}), then asked again.`;
}

const READBACK: Record<Lang, (words: string) => string> = {
  hi: (w) => `आपने कहा ${w}, सही है?`,
  bho: (w) => `रउआ कहनी ${w}, सही बा?`,
  mai: (w) => `अहाँ कहलहुँ ${w}, ठीक अछि?`,
};

export function readbackText(lang: Lang, value: number): string {
  return READBACK[lang](numberToWords(value, lang));
}

export function readbackEnglish(value: number): string {
  return `You said ${value}, is that right?`;
}

export type Topic =
  | "extra_charge"
  | "insurance"
  | "insurance_other"
  | "penalty"
  | "cooling_off"
  | "fee"
  | "total"
  | "weeks"
  | "instalment"
  | "cash"
  | "unknown";

// Words that say someone is asking her for money beyond the usual. "mang" is bounded so it
// does not fire inside "mangalwar".
const EXTRA_CHARGE_RE =
  /extra|एक्स्ट्रा|अलग\s*से|ऊपर\s*से|upar\s*se|alag\s*se|माँग|मांग|(?<![a-z])(?:maang|mang)(?![a-z])|बेसी|ज़्यादा\s*(?:पैसा|पइसा)|और\s*(?:ले|माँग|मांग)\S*/iu;
/** "560 के अलावा 30 और?": an amount asked for on top of one of her own. */
const ON_TOP_RE =
  /अलावा|अलावे|सिवा|सिवाय|अतिरिक्त|एक्स्ट्रा|extra|ऊपर\s*से|upar\s*se|अलग\s*से|alag\s*se|alawa|besides|on\s*top|in\s*addition/iu;
// "बीमार" (ill) is not "बीमा" (insurance).
const INSURANCE_RE = /बीमा(?!र)|इंश्योरेंस|bima(?!r)|beema(?!r)|insurance/iu;
// "छूट" alone is a discount; a missed week is "छूट गई", "छूटे", "छूटल".
const PENALTY_RE =
  /देर|देरी|late|जुर्माना|penalty|fine|छूट\s*(?:गई|गइल|गेल|जाए|जाई)|छूटे|छूटल|chhoot|चूक|miss|der\s|(?:नहीं|ना|नहि)\s*(?:दे|भर)\s*(?:पा|सक)\S*/iu;
// "वापस" alone is as often "pay back" as "give the loan back", so only the second counts here.
const COOLING_OFF_RE = /मना|cancel|refuse|cooling|नहीं\s*लेना|ना\s*लेब|लोन\s*(?:वापस|wapas|vapas)/iu;
// Bounded so "कटिहार" (a place) is not "कट" (cut).
const FEE_RE = /(?<![\p{L}\p{M}])(?:फीस|fee|कटौती|कटा|कटे|कट\s*(?:के|कर|गया|गइल|जाई|जाएगा)|काट\S*)/iu;
const TOTAL_RE = /कुल|total|टोटल|सब\s*मिला|लौटा|घुराब|lauta|वापस\s*कर/iu;
const WEEKS_RE = /कितने\s*हफ्ते|केतना\s*हफ्ता|कतेक\s*हफ्ता|कब\s*तक|साल|kitne\s*hafte|ketna\s*hafta|how\s*many\s*weeks/iu;
const INSTALMENT_RE = /किस्त|किश्त|kist|qist|instal|हर\s*हफ्त|weekly|कौन\s*दिन|किस\s*दिन|कोन\s*दिन/iu;
const CASH_RE = /हाथ|cash|haath|in\s*hand/iu;

/**
 * Someone else's death: a relative named just before the dying. Her insurance
 * covers her own life, so this is not answered with the insurance line.
 */
const RELATIVE_DIES_RE =
  /(?:पति|मरद|आदमी|बेटा|बेटी|बेटे|सास|ससुर|husband|pati|mard|beta|beti)\S*\s+(?:\S+\s+){0,2}?(?:मर|गुजर|गुज़र|चल\s*बस|न\s*रह|ना\s*रह|नहीं\s*रह|mar|guzar|die)/iu;

const TOPIC_PATTERNS: readonly [Topic, RegExp][] = [
  ["insurance", INSURANCE_RE],
  ["penalty", PENALTY_RE],
  ["total", TOTAL_RE],
  ["cooling_off", COOLING_OFF_RE],
  ["fee", FEE_RE],
  ["weeks", WEEKS_RE],
  ["instalment", INSTALMENT_RE],
  ["cash", CASH_RE],
];

/** Counting words below this ("एक बात पूछनी है") are not an amount someone is asking her for. */
const SMALLEST_CHARGE = 10;
/** "दो किस्त", "तीन हफ्ते": a count this small can multiply an instalment or a penalty. */
const LARGEST_MULTIPLE = 9;

const MONEY_WORDS: ReadonlySet<string> = new Set([
  "रुपया", "रुपये", "रुपए", "रुपैया", "रुपिया", "टाका", "टका", "rupaya", "rupaye", "rupees", "rupee", "rs",
]);
const WEEK_WORDS: ReadonlySet<string> = new Set([
  "हफ्ता", "हफ्ते", "हफ़्ता", "हफ़्ते", "हप्ता", "सप्ताह", "hafta", "hafte", "week", "weeks",
]);
/** A number followed by one of these counts something that is not money: a date, an hour, a rate, a number of instalments. */
const OTHER_UNIT_WORDS: ReadonlySet<string> = new Set([
  "दिन", "din", "day", "days", "तारीख", "tarikh", "बजे", "baje", "महीना", "महीने", "mahina", "month", "months",
  "साल", "year", "years", "परसेंट", "प्रतिशत", "फीसदी", "percent", "%", "किस्त", "किश्त", "kist", "बार",
]);

type Unit = "money" | "weeks" | "other" | "none";

interface Mention {
  value: number;
  unit: Unit;
}

/** "दो" is also "give", so the parser leaves it alone; before a unit word it can only be two. */
const TWO_WORDS: ReadonlySet<string> = new Set(["दो", "दू", "do"]);

function unitAfter(word: string): Unit {
  if (MONEY_WORDS.has(word)) {
    return "money";
  }
  if (WEEK_WORDS.has(word)) {
    return "weeks";
  }
  return OTHER_UNIT_WORDS.has(word) ? "other" : "none";
}

/** Every number in her question with what it counts, judged from the word after it. */
function mentions(question: string): Mention[] {
  const { tokens, numbers } = parseNumbersDetailed(question);
  const counted = new Set(numbers.map((span) => span.start));
  const twos: Mention[] = [];
  for (const [i, token] of tokens.entries()) {
    const unit = unitAfter(tokens[i + 1] ?? "");
    if (TWO_WORDS.has(token) && !counted.has(i) && (unit === "weeks" || unit === "other")) {
      twos.push({ value: 2, unit });
    }
  }
  return [...twos, ...numbers.map(toMention(tokens))];
}

function toMention(tokens: readonly string[]) {
  return (span: { value: number; end: number }): Mention => ({
    value: span.value,
    unit: unitAfter(tokens[span.end] ?? ""),
  });
}

/**
 * The term an amount in her question belongs to, or "extra_charge" when it is
 * not hers to pay. The instalment and the late penalty are the only amounts
 * anyone may collect from her; the fee and the insurance were cut once, at the
 * start. Several instalments or several missed weeks are still her own terms
 * when she names the count ("दो हफ्ते देर हुई तो सौ रुपये?").
 */
function topicOfAmount(amount: number, said: readonly Mention[], demanded: boolean, loan: Loan): Topic {
  if (amount === loan.instalment) {
    return "instalment";
  }
  if (amount === loan.latePenaltyPerWeek) {
    return "penalty";
  }
  const counts = said.map((m) => m.value).filter((n) => n >= 2 && n <= LARGEST_MULTIPLE);
  if (counts.some((n) => n * loan.instalment === amount)) {
    return "instalment";
  }
  if (counts.some((n) => n * loan.latePenaltyPerWeek === amount)) {
    return "penalty";
  }
  if (demanded) {
    return "extra_charge";
  }
  const settled: [number, Topic][] = [
    [loan.cashInHand, "cash"],
    [loan.principal, "cash"],
    [loan.totalRepayment, "total"],
    [loan.fee, "fee"],
    [loan.insurancePremium, "fee"],
    [loan.fee + loan.insurancePremium, "fee"],
  ];
  return settled.find(([figure]) => figure === amount)?.[1] ?? "extra_charge";
}

/**
 * What her question is about. An amount is settled first: any charge that is
 * not in her record is wrong (R-ASK-2). A number that counts days, a date, an
 * hour or a percentage is not an amount, and is never called a charge.
 */
function detectTopic(question: string, loan: Loan): Topic {
  const said = mentions(question);
  const demanded = EXTRA_CHARGE_RE.test(question);
  const amounts = said.filter((m) => (m.unit === "money" || m.unit === "none") && m.value >= SMALLEST_CHARGE);
  // With no unit, her loan's own number of weeks is the weeks, not an amount of rupees,
  // unless she asks about a charge or lateness ("देर होने पर 50 लगेगा?" on a 50-week loan).
  const aboutMoney = demanded || PENALTY_RE.test(question);
  const money = amounts.filter((m) => aboutMoney || !(m.unit === "none" && m.value === loan.weeks));
  const topics = money.map((m) => topicOfAmount(m.value, said, demanded, loan));
  // Her own instalment or penalty asked for on top of another figure is still a charge she does not owe;
  // asking what lateness adds is her penalty term, which the refusal line also states.
  const onTop = money.length > 0 && ON_TOP_RE.test(question) && !PENALTY_RE.test(question);
  if (onTop || topics.includes("extra_charge")) {
    return "extra_charge";
  }
  if (topics[0]) {
    return topics[0];
  }
  if (demanded) {
    return "extra_charge";
  }
  if (said.some((m) => m.unit === "weeks" || (m.unit === "none" && m.value === loan.weeks))) {
    return "weeks";
  }
  // "मैं मर गई तो?" is a question about the insurance even when she never says the word.
  if (DEATH_RE.test(question)) {
    return RELATIVE_DIES_RE.test(question) ? "insurance_other" : "insurance";
  }
  for (const [topic, re] of TOPIC_PATTERNS) {
    if (re.test(question)) {
      return topic;
    }
  }
  return "unknown";
}

const TOPIC_LINE: Partial<Record<Topic, string>> = {
  insurance: "explain.insurance",
  penalty: "explain.penalty",
  fee: "explain.cash_in_hand",
  total: "explain.total",
  weeks: "explain.weeks",
  instalment: "explain.instalment",
  cash: "explain.cash_in_hand",
};

const EXTRA_CHARGE: Record<Lang, (i: string, p: string) => string> = {
  hi: (i, p) => `नहीं। आपकी किस्त ${i} है, देर होने पर सिर्फ़ ${p}। ऊपर से कुछ मत दीजिए।`,
  bho: (i, p) => `ना। राउर किस्त ${i} बा, देर भइला पर खाली ${p}। ऊपर से कुछ जनि दीं।`,
  mai: (i, p) => `नहि। अहाँक किस्त ${i} अछि, देरी भेला पर खाली ${p}। ऊपर सँ किछु नहि दिअ।`,
};

const COOLING_OFF: Record<Lang, (d: string) => string> = {
  hi: (d) => `हाँ, आप ${d} दिन तक मना कर सकती हैं।`,
  bho: (d) => `हँ, रउआ ${d} दिन ले मना कर सकत बानी।`,
  mai: (d) => `हँ, अहाँ ${d} दिन धरि मना कऽ सकैत छी।`,
};

/** Her record insures her own life; it says nothing about anyone else's. */
const INSURANCE_IS_HERS: Record<Lang, string> = {
  hi: "आपके लोन का बीमा आपके न रहने पर लोन माफ़ करता है। किसी और के बारे में ब्रांच से पूछिए।",
  bho: "राउर लोन के बीमा रउआ ना रहला पर लोन माफ करेला। केहू अउर के बारे में ब्रांच से पूछीं।",
  mai: "अहाँक लोनक बीमा अहाँ नहि रहला पर लोन माफ करैत अछि। आन ककरो बारे मे ब्रांच सँ पुछू।",
};

const ASK_BRANCH: Record<Lang, string> = {
  hi: "यह बात ब्रांच से पूछिए।",
  bho: "ई बात ब्रांच से पूछीं।",
  mai: "ई गप ब्रांच सँ पुछू।",
};

/** R-FAIL-5: answer a mid-flow question from the loan record only. */
export function answerFromRecord(question: string, loan: Loan, lang: Lang): string {
  const topic = detectTopic(question, loan);
  const w = (n: number) => numberToWords(n, lang);
  if (topic === "extra_charge") {
    return EXTRA_CHARGE[lang](w(loan.instalment), w(loan.latePenaltyPerWeek));
  }
  if (topic === "cooling_off") {
    return COOLING_OFF[lang](w(loan.coolingOffDays));
  }
  if ((topic === "insurance" || topic === "insurance_other") && loan.insurancePremium === 0) {
    return noInsuranceText(lang);
  }
  if (topic === "insurance_other") {
    return INSURANCE_IS_HERS[lang];
  }
  const lineId = TOPIC_LINE[topic];
  if (lineId) {
    return lineTextFor(lang, lineId, loan);
  }
  return clauseAnswer(question, loan, lang)?.text ?? ASK_BRANCH[lang];
}

export function answerFromRecordEnglish(question: string, loan: Loan): string {
  const topic = detectTopic(question, loan);
  if (topic === "extra_charge") {
    return `No. Your instalment is ₹${loan.instalment}; if late, only ₹${loan.latePenaltyPerWeek}. Do not pay anything extra.`;
  }
  if (topic === "cooling_off") {
    return `Yes, you can refuse within ${loan.coolingOffDays} days.`;
  }
  if ((topic === "insurance" || topic === "insurance_other") && loan.insurancePremium === 0) {
    return "This demonstration loan does not include insurance.";
  }
  if (topic === "insurance_other") {
    return "The insurance on your loan clears it if you die. For anyone else, ask the branch.";
  }
  const lineId = TOPIC_LINE[topic];
  if (lineId) {
    return lineEnglish(lineId, loan);
  }
  return clauseAnswer(question, loan, "hi")?.textEn ?? "Please ask the branch about this.";
}

/** What Samjha says to a question about the loan, and where in the record it came from. */
export interface RecordAnswer {
  topic: Topic;
  text: string;
  textEn: string;
  /** The fixed line this answer is, when it is one; that line has a checked recording. */
  lineId: string | null;
}

/**
 * R-ASK-1..3: an answer to her question from her own loan record and nothing
 * else. A charge that is not in the record is refused; a question the record
 * cannot answer is sent to the branch. No model writes any of this.
 */
export function askRecord(question: string, loan: Loan, lang: Lang): RecordAnswer {
  const topic = detectTopic(question, loan);
  const spokenFresh = topic === "extra_charge" || topic === "cooling_off" || topic === "insurance_other" ||
    (topic === "insurance" && loan.insurancePremium === 0);
  const fixed = spokenFresh ? undefined : TOPIC_LINE[topic];
  return {
    topic,
    text: answerFromRecord(question, loan, lang),
    textEn: answerFromRecordEnglish(question, loan),
    lineId: fixed ?? null,
  };
}
