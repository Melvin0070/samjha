import type { Weekday } from "./types";

// \b is ASCII-only in JS, so Devanagari words need explicit letter lookarounds.
const NOT_LETTER_BEFORE = "(?<![\\p{L}\\p{M}\\p{N}])";
const NOT_LETTER_AFTER = "(?![\\p{L}\\p{M}\\p{N}])";

function words(alternatives: readonly string[], flags = "iu"): RegExp {
  return new RegExp(`${NOT_LETTER_BEFORE}(?:${alternatives.join("|")})${NOT_LETTER_AFTER}`, flags);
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

export const COACHING_CUE_RE = words([
  "bolo", "bol do", "bol de", "bol na", "kaho", "kah do", "bolu", "baaju",
  "बोलो", "बोल दो", "बोल दे", "बोल दऽ", "बोलऽ", "बोल न", "बोलिए", "बोलिये", "कहो", "कह दो", "कहऽ", "बोलू", "बाजू",
]);

export const ALTERNATION_WORDS: ReadonlySet<string> = new Set([
  "ya", "या", "or", "ki", "कि", "athwa", "athva", "अथवा", "वा", "kiya", "किंवा",
]);

export const DONT_KNOW_RE = words([
  "पता\\s*(?:नहीं|नही|ना|नइखे|नै|नहि)", "(?:नहीं|नही|ना|नै|नहि)\\s*पता",
  "मालूम\\s*(?:नहीं|नही|ना)", "(?:नहीं|नही|ना)\\s*मालूम",
  "(?:ना|नहीं|नहि)\\s*(?:जानीं|जानी|जानत|जानती|जानते|जानैत|जानै)", "नहि\\s*बुझल\\S*", "ना\\s*बुझाइल", "बुझाइल\\s*ना",
  "समझ\\s*(?:में\\s*)?(?:नहीं|ना)", "याद\\s*(?:नहीं|ना)", "भूल\\s*गई", "भुला\\s*गइनी",
  "pata\\s*(?:nahi|nahin|na|nai)", "(?:nahi|nahin)\\s*pata", "ma(?:a|)lo*o?m\\s*(?:nahi|nahin)",
  "(?:na|nahi)\\s*(?:jaani|jaanti|janti|jaanat)", "samajh?\\s*(?:nahi|nahin|na)", "yaad\\s*nahi",
  "don'?t\\s*know", "no\\s*idea", "not\\s*sure",
]);

const YES_WORDS = [
  "हाँ\\s*जी", "जी\\s*हाँ", "हां\\s*जी", "ठीक\\s*(?:है|बा|अछि)", "सही\\s*(?:है|बा|अछि)", "बिल्कुल", "बिलकुल",
  "हाँ", "हां", "हा", "हँ", "हओ", "जी", "हम्म", "हूँ", "सही", "ठीक", "अच्छा", "ओके",
  "haan\\s*ji", "theek\\s*(?:hai|ba)", "thik\\s*(?:hai|ba)", "sahi\\s*(?:hai|ba)",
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
export const TRAILING_CHECK_RE = /(?:सही|ठीक|sahi|theek|thik)\s*(?:है|बा|अछि|hai|ba)\s*[?।.!]*\s*$/iu;

export const DAY_RES: Readonly<Record<Weekday, RegExp>> = {
  mon: words(["सोम\\S*", "somvaar", "somwar", "somvar", "som", "monday"]),
  tue: words(["मंगल\\S*", "मङ्गल\\S*", "मंगर\\S*", "mangal\\w*", "mangar\\w*", "tuesday", "tues"]),
  wed: words(["बुध\\S*", "budh\\w*", "wednesday"]),
  thu: words(["गुरु\\S*", "गुरू\\S*", "बिफे", "बियफे", "बृहस्पत\\S*", "बिहफे", "guru\\w*", "brihaspat\\w*", "bife", "thursday"]),
  fri: words(["शुक्र\\S*", "सुक\\S*", "shukr\\w*", "sukk?ar\\w*", "friday"]),
  sat: words(["शनि\\S*", "सनिचर\\S*", "shani\\w*", "sanichar\\w*", "saturday"]),
  sun: words(["रवि\\S*", "इतवार", "एतवार", "ravi\\w*", "itwar", "etwar", "sunday"]),
};

export const DEATH_RE = words([
  "मर", "मरी", "मरे", "मरि", "मरब", "मरल\\S*", "मरले", "मरनी", "मरने", "मरना", "मरूँ", "मरूं", "मर\\s*(?:जाईं|जाई|जाऊँ|जाऊं|जाएँ|जाएं|गइनी|गइली|गइला|गई|गेलहुँ|जाय)",
  "मौत", "मृत्यु", "देहांत", "देहान्त", "स्वर्गवास", "गुजर\\S*", "गुज़र\\S*", "चल\\s*बस\\S*",
  "(?:ना|नहीं|न|नहि)\\s*(?:रहब|रहीं|रही|रहे|रहूँ|रहूं|रहें|रहलीं|रहि)",
  "mar", "mari", "mare", "marne", "marna", "marab", "marla", "mar\\s*(?:jaun|jau|jaye|jayen|gayi|gaye|jaai)",
  "maut", "mrityu", "death", "die", "dies", "died", "dead", "pass(?:es)?\\s*away", "guzar\\w*",
  "(?:na|nahi)\\s*(?:rahab|rahi|rahe|rahu|rahun)",
]);

export const CLEARED_RE = words([
  "माफ\\S*", "माफ़\\S*", "खत्म", "ख़त्म", "खतम", "साफ", "चुकता", "निपट\\S*",
  "maaf\\w*", "maf\\w*", "khatam", "khatm", "khattam", "saaf", "chukta",
  "waive\\w*", "clear\\w*", "cancel\\w*", "written\\s*off", "settled",
]);

export const INSURER_PAYS_RE =
  /(?:बीमा|इंश्योरेंस|इन्श्योरेंस|कंपनी|कम्पनी|bima|beema|insurance|company)\s*(?:\S+\s*){0,3}?(?:भर|दे|चुका|bhar|de|chuka|pay)/iu;

export const NEG_PAY_RE =
  /(?<![\p{L}\p{M}])(?:नहीं|नही|ना|न|नहि|नै|nahi|nahin|na|not|no|won'?t|don'?t|need\s*not)\s*(?:\S+\s*){0,2}?(?:भर|दे|चुका|लौटा|bhar|de|chuka|lauta|pay)/iu;

export const PAY_NEG_RE =
  /(?:भर|दे|चुका|लौटा|bhar|de|chuka|lauta|pay)\S*\s*(?:\S+\s*){0,3}?(?:नहीं|नही|ना|न|नहि|नै|nahi|nahin|na|not)(?![\p{L}\p{M}])/iu;
