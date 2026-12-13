import type { AnswerEvent } from "./types";

export type ChoiceReading = "chosen" | "not_chosen" | "declined" | "coached" | "unclear";

const SEPARATORS = /[^\p{L}\p{M}\p{N}'’\s]+/gu;
const INVISIBLE = /[\u00AD\u200B-\u200F\u2060-\u2064\uFEFF]/gu;
const SPACES = /\s+/gu;
const QUESTION = /[?？]/u;
const ADDRESS = /^(?:हाँ|हां|हँ|yes|नहीं|नही|नहि|ना|नै|no)\s+/u;
const NEGATIVE_ADDRESS = /^(?:नहीं|नही|नहि|ना|नै|no)(?:\s|$)/u;
const COACH = /^(?:(?:बोल|कह|बता)\s*(?:दो|दे|दीं|दियौ)|बोलो|कहो|(?:bol|kah|bata)\s*(?:do|de)|bolo|kaho|say)\s*(?:कि\s*|that\s*)?(?:हाँ|हां|हँ|नहीं|नहि|ना|haan|han|yes|no|(?:मैंने|हम|i)\s+)/iu;
const OBJECT = "(?:यह |ई |एहि |इस |the )?(?:बीमा|बिमा|इंश्योरेंस|bima|beema|insurance)";
const FIRST = "(?:मैंने|मैने|मैं|हम|हमने)";
const OWN = "(?:(?:खुद|ख़ुद|स्वयं|अपने|अपना से|अपने से|अपनी मर्जी से|अपन मर्जी सँ|अपन मर्जी से) )?";
const CHOSE = "(?:चुना|चुननी|चुनलहुँ|चुनलहुं|चुनल|लिया|लेनी|लेलहुँ|चाहती हूँ|चाही|चाहैत छी)";
const END = "(?: है| था| ह| बा| अछि| रहलीं| छलहुँ)?";
const NEGATED = "(?:नहीं|नही|नहि|नै|ना|नइखे)";
const CHOSEN = new RegExp(`^(?:${FIRST} ${OWN}${OBJECT} ${OWN}${CHOSE}${END}|(?:मुझे|हमके|हमरा) ${OBJECT} (?:चाहिए|चाही|चाहैत छी)|i (?:chose|picked|want) (?:the )?insurance(?: myself| on my own)?)$`, "iu");
const REFUSED = new RegExp(`^(?:${FIRST} ${OWN}${OBJECT} ${NEGATED} ${CHOSE}${END}|(?:मुझे|हमके|हमरा) ${OBJECT} ${NEGATED} (?:चाहिए|चाही|चाहैत छी)|i (?:did not|didn't|didn’t|do not|don't|don’t) (?:choose|pick|want) (?:the )?insurance|i (?:refuse|decline) (?:the )?insurance)$`, "iu");
const DECLINED = /^(?:(?:मुझे|हमके|हमरा) (?:यह |ई |एहि )?(?:लोन|ऋण|कर्ज|कर्ज़|करजा) (?:नहीं|नही|नहि|नै|ना) (?:चाहिए|चाही)|(?:मैं|हम) (?:यह |ई )?(?:लोन|ऋण|कर्ज|कर्ज़|करजा) (?:नहीं|नही|नहि|नै|ना) (?:लेना चाहती हूँ|लूँगी|लूंगी|लेब|लेबय)|i (?:decline|refuse) (?:this|the) loan|i (?:do not|don't|don’t) want (?:this|the) loan)$/iu;

/** Deliberately closed phrases. Unfamiliar, quoted, conditional or mixed replies ask again. */
export function readChoice(raw: string): ChoiceReading {
  const text = raw.normalize("NFC").replace(INVISIBLE, "").replace(SEPARATORS, " ").trim().replace(SPACES, " ").toLowerCase();
  if (COACH.test(text)) return "coached";
  if (QUESTION.test(raw)) return "unclear";
  const statement = text.replace(ADDRESS, "");
  if (DECLINED.test(statement)) return "declined";
  if (REFUSED.test(statement)) return "not_chosen";
  if (CHOSEN.test(statement) && !NEGATIVE_ADDRESS.test(text)) return "chosen";
  return "unclear";
}

export type ChoiceResult = ChoiceReading | "disambiguate" | "repeat" | "noise";

/** Typed and packaged samples are demo evidence only; voiced consent needs two distinct recognizers. */
export function decideChoice(event: AnswerEvent): ChoiceResult {
  const first = readChoice(event.transcript);
  const witnesses = event.sources ?? [];
  const readings = witnesses.map(({ text }) => readChoice(text));
  if (event.coaching !== null || event.grade.deterministic.coachingCue || first === "coached" || readings.includes("coached")) return "coached";
  if (event.grade.deterministic.intent === "repeat") return "repeat";
  if (event.grade.verdict === "noise" || event.grade.deterministic.echo === true) return "noise";
  if (event.channel === "typed" || event.channel === "sample") return first;
  const providers = new Set(witnesses.map(({ provider }) => provider));
  if (providers.size !== 2 || readings.length !== 2 || readings.some((reading) => reading !== first)) return "disambiguate";
  return first;
}
