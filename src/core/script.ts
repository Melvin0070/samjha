import { SEED_LOAN } from "./loan";
import { numberToWords, parseNumbers } from "./numbers";
import { ENGLISH, HALF_QUESTION, LINES, lineCtx, REEXPLAIN, type ReexplainKey } from "./script-text";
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
  const line = LINES[lang][lineId];
  if (!line) {
    throw new Error(`Unknown script line "${lineId}"`);
  }
  return line(lineCtx(lang, loan));
}

/** Fixed line for the seed loan; pre-rendered audio is generated from this text. */
export function lineText(lang: Lang, lineId: string): string {
  return lineTextFor(lang, lineId, SEED_LOAN);
}

export function lineEnglish(lineId: string, loan: Loan = SEED_LOAN): string {
  const line = ENGLISH[lineId];
  if (!line) {
    throw new Error(`Unknown script line "${lineId}"`);
  }
  return line(loan);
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

/** R-FAIL-1: a different explanation per attempt, ending by asking again. */
export function cannedReexplain(
  factId: FactId,
  lang: Lang,
  attempt: number,
  owed: string[],
  loan: Loan,
): string {
  const half = owedHalf(factId, owed);
  const key: ReexplainKey = half ? `instalment.${half}` : factId;
  const variants = REEXPLAIN[lang][key];
  const index = (Math.max(attempt, 1) - 1) % VARIANT_COUNT;
  const ctx = lineCtx(lang, loan);
  const explanation = variants[index]?.(ctx) ?? variants[0](ctx);
  const question = half ? HALF_QUESTION[lang][half] : lineTextFor(lang, `ask.${factId}`, loan);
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
  | "penalty"
  | "cooling_off"
  | "fee"
  | "total"
  | "weeks"
  | "instalment"
  | "cash"
  | "unknown";

const EXTRA_CHARGE_RE = /extra|एक्स्ट्रा|अलग\s*से|ऊपर\s*से|upar\s*se|alag\s*se|माँग|मांग|maang|mang|बेसी|ज़्यादा\s*(?:पैसा|पइसा)/iu;
const INSURANCE_RE = /बीमा|इंश्योरेंस|bima|beema|insurance/iu;
const PENALTY_RE = /देर|देरी|late|जुर्माना|penalty|fine|छूट|छुट|chhoot|der\s/iu;
const COOLING_OFF_RE = /मना|cancel|वापस|wapas|vapas|refuse|cooling|नहीं\s*लेना|ना\s*लेब/iu;
const FEE_RE = /फीस|fee|कटौती|कट/iu;
const TOTAL_RE = /कुल|total|टोटल|सब\s*मिला|लौटा|घुराब|lauta/iu;
const WEEKS_RE = /कितने\s*हफ्ते|केतना\s*हफ्ता|कतेक\s*हफ्ता|कब\s*तक|साल|kitne\s*hafte|ketna\s*hafta|how\s*many\s*weeks/iu;
const INSTALMENT_RE = /किस्त|किश्त|kist|qist|instal|हर\s*हफ्त|weekly|कौन\s*दिन|किस\s*दिन|कोन\s*दिन/iu;
const CASH_RE = /हाथ|cash|haath|in\s*hand/iu;

const TOPIC_PATTERNS: readonly [Topic, RegExp][] = [
  ["insurance", INSURANCE_RE],
  ["penalty", PENALTY_RE],
  ["cooling_off", COOLING_OFF_RE],
  ["fee", FEE_RE],
  ["total", TOTAL_RE],
  ["weeks", WEEKS_RE],
  ["instalment", INSTALMENT_RE],
  ["cash", CASH_RE],
];

function knownAmounts(loan: Loan): Set<number> {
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
  ]);
}

/** Counting words below this ("एक बात पूछनी है") are not an amount someone is asking her for. */
const SMALLEST_CHARGE = 10;

/** The term of the loan each of its own figures belongs to, for "870 देना है, सही है?". */
function topicOfFigure(value: number, loan: Loan): Topic | null {
  const byFigure: [number, Topic][] = [
    [loan.instalment, "instalment"],
    [loan.latePenaltyPerWeek, "penalty"],
    [loan.cashInHand, "cash"],
    [loan.totalRepayment, "total"],
    [loan.weeks, "weeks"],
    [loan.fee, "fee"],
    [loan.insurancePremium, "insurance"],
    [loan.principal, "cash"],
  ];
  return byFigure.find(([figure]) => figure === value)?.[1] ?? null;
}

/** Any charge not in her record is wrong, so an unknown figure is checked first. */
function detectTopic(question: string, loan: Loan): Topic {
  const known = knownAmounts(loan);
  const figures = parseNumbers(question);
  const unknownFigure = figures.some((n) => n >= SMALLEST_CHARGE && !known.has(n));
  if (unknownFigure || EXTRA_CHARGE_RE.test(question)) {
    return "extra_charge";
  }
  for (const [topic, re] of TOPIC_PATTERNS) {
    if (re.test(question)) {
      return topic;
    }
  }
  for (const figure of figures) {
    const topic = topicOfFigure(figure, loan);
    if (topic) {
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
  const lineId = TOPIC_LINE[topic];
  return lineId ? lineTextFor(lang, lineId, loan) : ASK_BRANCH[lang];
}

export function answerFromRecordEnglish(question: string, loan: Loan): string {
  const topic = detectTopic(question, loan);
  if (topic === "extra_charge") {
    return `No. Your instalment is ₹${loan.instalment}; if late, only ₹${loan.latePenaltyPerWeek}. Do not pay anything extra.`;
  }
  if (topic === "cooling_off") {
    return `Yes, you can refuse within ${loan.coolingOffDays} days.`;
  }
  const lineId = TOPIC_LINE[topic];
  return lineId ? lineEnglish(lineId, loan) : "Please ask the branch about this.";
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
  const fixed = topic === "extra_charge" || topic === "cooling_off" ? undefined : TOPIC_LINE[topic];
  return {
    topic,
    text: answerFromRecord(question, loan, lang),
    textEn: answerFromRecordEnglish(question, loan),
    lineId: fixed ?? null,
  };
}
