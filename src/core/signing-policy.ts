import type { AnswerEvent } from "./types";
import { readYesNo } from "./yes-no";

export type ChoiceReading = "chosen" | "not_chosen" | "declined" | "coached" | "unclear";

const SEPARATORS = /[^\p{L}\p{M}\p{N}'’\s]+/gu;
const INVISIBLE = /[\u00AD\u200B-\u200F\u2060-\u2064\uFEFF]/gu;
const SPACES = /\s+/gu;
const QUESTION = /[?？]/u;
const COACH = /^(?:(?:बोल|कह|बता)\s*(?:दो|दे|दीं|दियौ)|बोलो|कहो|(?:bol|kah|bata)\s*(?:do|de)|bolo|kaho|say)\s*(?:कि\s*|that\s*)?(?:हाँ|हां|हँ|नहीं|नहि|ना|haan|han|yes|no|(?:मैंने|हम|i)\s+)/iu;
const DECLINED = /^(?:(?:मुझे|हमके|हमरा) (?:यह |ई |एहि )?(?:लोन|ऋण|कर्ज|कर्ज़|करजा) (?:नहीं|नही|नहि|नै|ना) (?:चाहिए|चाही)|(?:मैं|हम) (?:यह |ई )?(?:लोन|ऋण|कर्ज|कर्ज़|करजा) (?:नहीं|नही|नहि|नै|ना) (?:लेना चाहती हूँ|लूँगी|लूंगी|लेब|लेबय)|i (?:decline|refuse) (?:this|the) loan|i (?:do not|don't|don’t) want (?:this|the) loan)$/iu;
const CLAUSE_BREAK = /[,;:.!।|]+|\s(?:लेकिन|पर|परंतु|मगर|बाकी|मुदा|lekin|par|magar|baaki|baki|muda|या|कि|आ|और|but|or|and|then|तो|त|तऽ)\s/giu;
const QUOTES = /["“”«»]/u;
const ADDRESS = /^(?:हाँ|हां|हँ|yes|नहीं|नही|नहि|ना|नै|no)\s+/u;
// A leading question word needs no question mark: recognisers often drop it. "की" and "का" lead Maithili and Bhojpuri questions.
const LEADING_QUESTION = /^(?:(?:did|do|does|is|was|should|can|will|have) (?:i|me)\b|(?:की|का|क्या|kya|ki|ka) )/u;

const INSURANCE = new Set(["बीमा", "बिमा", "बीमे", "इंश्योरेंस", "इन्श्योरेंस", "इंशुरेंस", "bima", "beema", "bimaa", "insurance", "insurence"]);
const NEGATION = new Set(["नहीं", "नही", "नहि", "ना", "नै", "नइखे", "नय", "मत", "nahi", "nahin", "nai", "na", "mat", "not", "never", "no", "didn't", "didnt", "don't", "dont", "won't", "wont", "never"]);
const FIRST_PERSON = new Set([
  "मैंने", "मैने", "मैं", "मै", "मुझे", "मुझको", "मेरी", "मेरा", "हम", "हमने", "हमरा", "हमके", "हमको", "हमें", "हमार", "हमर", "खुद", "ख़ुद", "स्वयं", "अपने", "अपना", "अपन",
  "maine", "main", "mai", "mujhe", "hum", "humne", "hamne", "hamra", "khud", "apne", "i", "me", "my", "myself",
]);
// Anyone else acting, or her words reported: a choice someone else made or voiced is not hers.
const OTHER_VOICE = new Set([
  "उसने", "उन्होंने", "वो", "वह", "वे", "ऊ", "ओ", "ओकरा", "उनका", "आप", "आपने", "तुम", "रउआ", "अहाँ", "सर", "साहब", "मैडम", "एजेंट", "अधिकारी", "भैया", "दीदी",
  "usne", "unhone", "wo", "woh", "aap", "aapne", "sir", "sahab", "agent", "officer", "bhaiya", "didi",
  "he", "she", "they", "him", "her", "them", "you", "agent",
]);
// Reported words: what she says someone said is not her own choice or refusal.
const SAID = new Set([
  "कहा", "कहे", "कहें", "कहलक", "कहलस", "कहलन", "बोला", "बोली", "बोले", "बोलल", "बतावल", "बताया", "kaha", "kahe", "bola", "boli", "bole", "said", "told", "says",
]);
// Doubt, conditions and questions never settle a choice either way.
const DOUBT = new Set([
  "शायद", "अगर", "यदि", "जब", "पता", "मालूम", "लगता", "सोचती", "सोच", "क्या", "क्यों", "काहे", "कौन", "जरूरी", "ज़रूरी",
  "shayad", "agar", "pata", "maloom", "lagta", "kya", "kyun", "kyon", "zaroori", "jaruri",
  "maybe", "perhaps", "if", "unless", "think", "guess", "know", "sure", "why", "what", "whether",
]);
const VERB_STEMS = ["चुन", "चाह", "माँग", "मांग", "मंग", "फैसल", "फ़ैसल", "chun", "chah", "maang", "mang", "choos", "chose", "pick", "want", "ask", "need", "decid", "agree", "opt"];
const VERB_WORDS = new Set(["लिया", "लिये", "लिए", "ली", "लेना", "लेने", "लूँगी", "लूंगी", "लेब", "लेहब", "लेनी", "लेलीं", "लेलहुँ", "लेलहुं", "liya", "li", "lena", "lungi", "take", "took", "taken"]);
const NEGATION_REACH = 2;

type Polarity = "yes" | "no" | "bare_no" | "mixed" | null;

function isVerb(word: string): boolean {
  return VERB_WORDS.has(word) || VERB_STEMS.some((stem) => word.startsWith(stem));
}

function words(text: string): string[] {
  const clean = text.normalize("NFC").replace(INVISIBLE, "").replace(SEPARATORS, " ").replace(SPACES, " ").trim().toLowerCase();
  return clean === "" ? [] : clean.split(" ");
}

/** A clause's stance: negated verbs refuse. A stray negation, or negated and plain verbs together, is mixed. */
function polarity(list: string[]): Polarity {
  const verbs = list.flatMap((word, i) => (isVerb(word) ? [i] : []));
  const negations = list.flatMap((word, i) => (NEGATION.has(word) ? [i] : []));
  if (verbs.length === 0) return negations.length > 0 ? "bare_no" : null;
  const near = (a: number, b: number): boolean => b - a <= NEGATION_REACH && b - a >= -1;
  const strays = negations.filter((n) => !verbs.some((v) => near(n, v)));
  const negated = verbs.filter((v) => negations.some((n) => near(n, v)));
  if (strays.length > 0 || (negated.length > 0 && negated.length < verbs.length)) return "mixed";
  return negated.length > 0 ? "no" : "yes";
}

/**
 * Reads her answer to the open insurance question. A refusal needs only a negated choice of the insurance.
 * A choice needs a first-person, un-negated choice of the insurance with no doubt, no question, no one else's
 * voice and no contrary clause. Anything else asks again: a wrong "chosen" is the failure that matters most.
 */
export function readChoice(raw: string): ChoiceReading {
  const text = words(raw).join(" ");
  if (COACH.test(text)) return "coached";
  if (QUESTION.test(raw) || QUOTES.test(raw)) return "unclear";
  const statement = text.replace(ADDRESS, "");
  if (DECLINED.test(statement)) return "declined";
  const all = words(raw);
  if (!all.some((w) => INSURANCE.has(w)) || all.some((w) => DOUBT.has(w) || SAID.has(w)) || LEADING_QUESTION.test(text)) return "unclear";
  const stances = raw.split(CLAUSE_BREAK).map((clause) => polarity(words(clause ?? ""))).filter((p) => p !== null);
  if (stances.includes("mixed") || !stances.some((p) => p === "yes" || p === "no")) return "unclear";
  if (stances.every((p) => p === "no" || p === "bare_no")) return "not_chosen";
  if (stances.every((p) => p === "yes") && all.some((w) => FIRST_PERSON.has(w)) && !all.some((w) => OTHER_VOICE.has(w))) return "chosen";
  return "unclear";
}

export type ChoiceResult = ChoiceReading | "confirm" | "disambiguate" | "repeat" | "noise";
export type ReadBack = "chosen" | "not_chosen";

/** Typed and packaged samples are demo evidence only. Voiced consent needs two agreeing recognisers, or one and her yes to the read-back. */
export function decideChoice(event: AnswerEvent, readBack: ReadBack | null = null): ChoiceResult {
  const first = readChoice(event.transcript);
  const witnesses = event.sources ?? [];
  const readings = witnesses.map(({ text }) => readChoice(text));
  if (event.coaching !== null || event.grade.deterministic.coachingCue || first === "coached" || readings.includes("coached")) return "coached";
  if (event.grade.deterministic.intent === "repeat") return "repeat";
  if (event.grade.verdict === "noise" || event.grade.deterministic.echo === true) return "noise";
  // After a read-back of her own words, her plain yes settles it; every recogniser must hear the yes (R-CONSENT-12).
  if (readBack !== null && [event.transcript, ...witnesses.map(({ text }) => text)].every((text) => readYesNo(text) === "yes")) return readBack;
  if (event.channel === "typed" || event.channel === "sample") return first;
  const providers = new Set(witnesses.map(({ provider }) => provider));
  const settles = first === "chosen" || first === "not_chosen";
  if (providers.size < 2 && settles && readings.every((reading) => reading === first)) return "confirm";
  if (providers.size !== 2 || readings.length !== 2 || readings.some((reading) => reading !== first)) return "disambiguate";
  return first;
}
