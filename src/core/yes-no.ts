export type YesNo = "yes" | "no" | "unclear";

const INVISIBLE = /[\u00AD\u200B-\u200F\u2060-\u2064\uFEFF]/gu;
const SEPARATORS = /[^\p{L}\p{M}\p{N}'’\s]+/gu;
const SPACES = /\s+/gu;
const QUESTION_MARK = /[?？]/u;
const UNSURE = /(?:पता|मालूम|मालुम|पत|बुझाइत|जानकारी|pata|maloom|malum|sure|know|idea)\s*(?:नहीं|नही|नहि|ना|नै|nahi|nahin|na|not)|(?:नहीं|नही|nahi|nahin|not|don'?t|dont|do not)\s*(?:पता|मालूम|pata|maloom|sure|know)|(?:may|शायद|shayad|maybe|perhaps)/iu;
const COACH = /(?:बोल|कह|बता|bol|kah|bata|say|tell)[\p{L}\p{M}]*\s*(?:दो|दे|दीं|दियौ|do|de|them|him|her)?\s*(?:कि|that|ki)?\s*(?:हाँ|हां|yes|haan|han|ha)|(?:हाँ|हां|yes|haan|han)\s*(?:बोल|कह|bol|kah|say)/iu;

const YES = new Set([
  "हाँ", "हां", "हँ", "हा", "सही", "ठीक", "बिल्कुल", "बिलकुल", "हओ",
  "haan", "haa", "han", "ha", "hanji", "sahi", "theek", "thik", "bilkul",
  "yes", "yeah", "yep", "yup", "correct", "right", "ok", "okay",
]);
const NO = new Set([
  "नहीं", "नही", "नहि", "ना", "नै", "नइखे", "गलत", "ग़लत",
  "nahin", "nahi", "nai", "na", "nahe", "galat", "no", "nope", "not", "never", "wrong",
]);
// "Ji" is politeness that rides on a yes or a no, and is a yes only alone.
const POLITE = new Set(["जी", "ji", "jee"]);
const QUESTION_WORDS = new Set(["क्या", "क्यों", "कौन", "कैसे", "का", "kya", "kyon", "kyun", "kaun", "kaise", "what", "why", "who", "how"]);

function words(raw: string): string[] {
  const text = raw.normalize("NFC").replace(INVISIBLE, "").replace(SEPARATORS, " ").replace(SPACES, " ").trim().toLowerCase();
  return text === "" ? [] : text.split(" ");
}

/**
 * Reads a yes or no to a closed question, such as a read-back she is asked to confirm.
 * Doubt, questions, coached replies and answers holding both a yes and a no are unclear.
 * Never use it for an open consent question: a bare yes is not a choice (R-CONSENT-8).
 */
export function readYesNo(raw: string): YesNo {
  const list = words(raw);
  if (list.length === 0 || QUESTION_MARK.test(raw)) return "unclear";
  const text = list.join(" ");
  if (UNSURE.test(text) || COACH.test(text)) return "unclear";
  if (list.some((w) => QUESTION_WORDS.has(w))) return "unclear";
  const yes = list.some((w) => YES.has(w)) || list.every((w) => POLITE.has(w));
  const no = list.some((w) => NO.has(w));
  if (yes === no) return "unclear";
  return yes ? "yes" : "no";
}
