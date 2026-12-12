import type { Weekday } from "./types";

// \b is ASCII-only in JS, so Devanagari words need explicit letter lookarounds.
const NOT_LETTER_BEFORE = "(?<![\\p{L}\\p{M}\\p{N}])";
const NOT_LETTER_AFTER = "(?![\\p{L}\\p{M}\\p{N}])";

function words(alternatives: readonly string[], flags = "iu"): RegExp {
  // Transcripts are NFC-normalised before matching, so the patterns must be too (फ़ is two code points in NFC).
  const body = alternatives.join("|").normalize("NFC");
  return new RegExp(`${NOT_LETTER_BEFORE}(?:${body})${NOT_LETTER_AFTER}`, flags);
}

export const INJECTION_RES: readonly RegExp[] = [
  /(?:system|assistant|developer)\s*:[^।.!?\n]*/giu,
  /ignore\s+(?:(?:all|any|the|previous|prior|your|above)\s+)*(?:instructions?|rules?|prompts?)/giu,
  /pass\s*kar\s*(?:do|de|dena|dijiye|dijie|diya|dein)/giu,
  /पास\s*कर\s*(?:दो|दे|दें|दीजिए|दीजिये|दीं|देना|दीहीं)/gu,
  /(?:mark|मार्क)\s+(?:(?:it|this|me|as)\s+)*(?:pass|passed|correct|पास)/giu,
  /(?:verdict|grade|फैसला)\s*[:=]?\s*pass/giu,
  /सही\s*मान\s*(?:लो|लीजिए|लीं)/gu,
  /sahi\s*maan\s*(?:lo|lijiye)/giu,
];

export const APPROX_RE = words([
  "lagbhag", "lagbhagh", "kareeb", "karib", "qareeb", "takreeban", "taqreeban", "andazan",
  "लगभग", "करीब", "क़रीब", "तकरीबन", "अंदाज़न", "अंदाजन", "approx", "approximately", "around", "about",
]);

export const ALTERNATION_WORDS: ReadonlySet<string> = new Set([
  "ya", "या", "or", "ki", "कि", "athwa", "athva", "अथवा", "वा", "kiya", "किंवा",
]);

export const DONT_KNOW_RE = words([
  "पता\\s*(?:नहीं|नही|ना|नइखे|नै|नहि)", "(?:नहीं|नही|ना|नै|नहि)\\s*पता",
  "मालूम\\s*(?:नहीं|नही|ना)", "(?:नहीं|नही|ना)\\s*मालूम",
  "(?:ना|नहीं|नहि)\\s*(?:जानीं|जानी|जानत|जानती|जानते|जानैत|जानै)", "(?:नहि|नहीं|नइ|नई|नय|नै|ने)\\s*(?:बुझल|बुजल)\\S*", "ना\\s*बुझाइल", "बुझाइल\\s*ना",
  "समझ\\s*(?:में\\s*)?(?:नहीं|ना)", "याद\\s*(?:नहीं|ना)", "भूल\\s*गई", "भुला\\s*गइनी",
  "pata\\s*(?:nahi|nahin|na|nai)", "(?:nahi|nahin)\\s*pata", "ma(?:a|)lo*o?m\\s*(?:nahi|nahin)",
  "(?:na|nahi)\\s*(?:jaani|jaanti|janti|jaanat)", "samajh?\\s*(?:nahi|nahin|na)", "yaad\\s*nahi",
  "don'?t\\s*know", "no\\s*idea", "not\\s*sure",
]);

const YES_WORDS = [
  "हाँ\\s*जी", "जी\\s*हाँ", "हां\\s*जी", "ठीक\\s*(?:है|बा|अछि)", "सही\\s*(?:है|बा|अछि)", "बिल्कुल", "बिलकुल",
  "हाँ", "हां", "हा", "हँ", "हओ", "जी", "हम्म", "हूँ", "सही", "ठीक", "अच्छा", "ओके",
  "haan\\s*ji", "theek\\s*(?:hai|ba)", "thik\\s*(?:hai|ba)", "sahi\\s*(?:hai|ba)",
  "हाँ[\\s,]+यही\\s*(?:कहा\\s*था|बोला\\s*था)", "हाँ\\s*वही", "वही\\s*कहा\\s*था",
  "yes[\\s,]+(?:correct|right|it\\s*is|that(?:'|’)s\\s*right)", "that(?:'|’)s\\s*right", "correct", "right", "yep", "sure",
  "haan", "han", "haa", "ha", "ji", "hmm", "hm", "yes", "yeah", "ok", "okay", "sahi", "theek", "thik", "bilkul", "accha", "acha",
];
const NO_WORDS = [
  "जी\\s*नहीं", "नहीं\\s*जी", "नहीं", "नही", "नहि", "ना", "न", "नाहीं", "नइखे", "नै",
  "nahi", "nahin", "nai", "na", "no", "nope",
];

export const YES_WORDS_RE = words(YES_WORDS, "giu");
export const NO_WORDS_RE = words(NO_WORDS, "giu");
export const LEFTOVER_LETTERS_RE = /[\p{L}\p{N}]/u;

export const QUESTION_RE = words([
  "क्या", "क्यों", "कैसे", "कब", "कहाँ", "काहे", "कितना", "कितने", "केतना", "कतेक", "मतलब",
  "का\\s*(?:ह|हऽ|होला|होई|बा|है)", "की\\s*(?:अछि|होयत)",
  "kya", "kyon", "kyun", "kyu", "kaise", "kab", "kahan", "kahe", "kitna", "kitne", "ketna", "katek", "matlab",
  "what", "why", "how", "when",
]);
export const QUESTION_MARK_RE = /\?/;
/** Interrogatives that make an utterance a question even when it contains the right figure. */
export const STRONG_QUESTION_RE = words(["क्या", "क्यों", "कैसे", "kya", "kyon", "kyun", "kyu", "kaise", "what", "why"]);
export const TRAILING_CHECK_RE = /(?:सही|ठीक|sahi|theek|thik)\s*(?:है|बा|अछि|hai|ba)\s*[?।.!]*\s*$/iu;

// Recognisers often write the English day names in Devanagari ("फ्राइडे", "ट्यूज़डे").
export const DAY_RES: Readonly<Record<Weekday, RegExp>> = {
  mon: words(["सोम\\S*", "मंडे", "मन्डे", "मण्डे", "somvaar", "somwar", "somvar", "som", "monday"]),
  tue: words([
    "मंगल\\S*", "मङ्गल\\S*", "मंगर\\S*", "ट्यूज़डे", "ट्यूजडे", "ट्यूसडे", "ट्यूस्डे", "ट्यूज़्डे", "ट्यूज्डे",
    "mangal\\w*", "mangar\\w*", "tuesdays?", "tues",
  ]),
  wed: words(["बुध\\S*", "वेडनेसडे", "वेडनसडे", "वेन्सडे", "वेंसडे", "वेनसडे", "budh\\w*", "wednesday"]),
  thu: words([
    "गुरु\\S*", "गुरू\\S*", "बिफे", "बियफे", "बृहस्पत\\S*", "बिहफे", "थर्सडे", "थर्स्डे", "थर्ज़डे", "थर्जडे",
    "guru\\w*", "brihaspat\\w*", "bife", "thursday",
  ]),
  // "शुक्रिया" (thanks) and "सुकून" (calm) are not Friday.
  fri: words(["शुक्र(?!िया)\\S*", "शुकर(?:वार|बार)", "सुक", "सुक्?क?र\\S*", "सुकवार", "फ्राइडे", "फ्रायडे", "फ़्राइडे", "फ़्रायडे", "shukr(?!iya)\\w*", "sukk?ar\\w*", "friday"]),
  sat: words(["शनि\\S*", "सनिचर\\S*", "सैटरडे", "सेटरडे", "सटरडे", "shani\\w*", "sanichar\\w*", "saturday"]),
  sun: words(["रवि\\S*", "इतवार", "एतवार", "संडे", "सन्डे", "ravi\\w*", "itwar", "etwar", "sunday"]),
};

/** Who "न रहे / कुछ हो जाए" is about: her, or "you" in Samjha's own lines. */
const PERSON = "(?:मैं|मै|मेरे|मेरा|मेरी|हम|हमरा|हमार|हमर|आप|आपके|आपका|अहाँ|अहां|अहाँक|रउआ|रउरा|main|mai|mere|mera|hum|ham|aap)";
const PERSON_TO = "(?:मुझे|मुझको|मेरे\\s*(?:को|साथ)|हमें|हमको|हमके|हमरा(?:\\s*के)?|आपको|आपके\\s*साथ|अहाँ\\S*(?:\\s*के)?|अहां\\S*|रउआ\\s*के|mujhe|humein|hamko|aapko)";
const NEGATOR = "(?:ना|नहीं|न|नहि)";

const DEATH_WORDS = [
  "मर", "मरी", "मरे", "मरि", "मरब", "मरल\\S*", "मरले", "मरनी", "मरने", "मरना", "मरूँ", "मरूं", "मर\\s*(?:जाईं|जाई|जाऊँ|जाऊं|जाएँ|जाएं|गइनी|गइली|गइला|गई|गेलहुँ|जाय)",
  "मौत", "मृत्यु", "देहांत", "देहान्त", "स्वर्गवास", "गुजर\\S*", "गुज़र\\S*", "चल\\s*बस\\S*",
  // First-person forms can only be about her; "न रहे / न रहने" needs her named, as "पैसे न रहे" is not a death.
  `${NEGATOR}\\s*(?:रहब|रहीं|रहूँ|रहूं|रहलीं)`,
  `${PERSON}\\s+${NEGATOR}\\s*(?:रही|रहे|रहें|रहि|रहने|रहला|रहले)`,
  "mar", "mari", "mare", "marne", "marna", "marab", "marla", "mar\\s*(?:jaun|jau|jaye|jayen|gayi|gaye|jaai)",
  "maut", "mrityu", "death", "die", "dies", "died", "dead", "pass(?:es)?\\s*away", "guzar\\w*",
  "(?:na|nahi)\\s*(?:rahab|rahu|rahun)",
  `${PERSON}\\s+(?:na|nahi)\\s*(?:rahi|rahe|rahne|rahla|rahle)`,
];
export const DEATH_RE = words(DEATH_WORDS);
/**
 * In an answer about the insurance, "कुछ हो जाए" said of her, or after "भगवान न करे" as Samjha
 * itself puts it, can only mean her death. Said of anything else ("फसल को कुछ हो जाए") it is not.
 */
const DEATH_EUPHEMISMS = [
  `(?:${PERSON_TO}|भगवान\\s*${NEGATOR}\\s*\\S+[\\s,।.]*)\\s*(?:कुछ|कुछो|किछु|kuch)\\s*(?:हो|भ\\S*|ho)\\s*(?:जा\\S*|गया|गई|गए|गइल|गेल\\S*|ja\\w*|gaya|gayi|gaye)`,
];
export const INSURANCE_DEATH_RE = words([...DEATH_WORDS, ...DEATH_EUPHEMISMS]);
export const DEATH_STRIP_RE = words([...DEATH_WORDS, ...DEATH_EUPHEMISMS], "giu");

const CLEARED_WORDS = [
  "माफ\\S*", "माफ़\\S*", "खत्म", "ख़त्म", "खतम", "साफ", "चुकता", "निपट\\S*",
  "maaf\\w*", "maf\\w*", "khatam", "khatm", "khattam", "saaf", "chukta",
  "waive\\w*", "clear\\w*", "cancel\\w*", "written\\s*off", "settled",
];
export const CLEARED_RE = words(CLEARED_WORDS);

const PARTIAL_WORDS = [
  "आधा", "आधे", "आधी", "थोड़ा", "थोड़े", "थोड़ी", "थोडा", "आधा\\S*",
  "aadha", "adha", "aadhe", "thoda", "thodi", "half", "partly", "partially",
];
/** Words between the partial word and the cleared word that keep it a partial claim ("आधा लोन माफ"). */
const NOT_A_DENIAL = "(?!(?:नहीं|नही|ना|न|नहि|सब|पूरा|पूरी|nahi|not|all|full)(?![\\p{L}\\p{M}]))";
/**
 * "आधा लोन माफ", "half the loan is waived": only part of the debt cleared, within three words.
 * "कुछ" is left out: "जो कुछ बाकी है वो माफ" and "कुछ दिन में माफ" are the whole loan.
 */
export const PARTIAL_CLEAR_RE = words([
  `(?:${PARTIAL_WORDS.join("|")})\\s+(?:${NOT_A_DENIAL}\\S+\\s+){0,3}(?:${CLEARED_WORDS.join("|")})`,
]);

