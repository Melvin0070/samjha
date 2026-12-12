import type { FactId } from "./types";

const TURN_WORDS = /[^\p{L}\p{M}\p{N}'’\s]+/gu;
const SPACES = /\s+/gu;
const REPEAT_REQUEST = /^(?:(?:(?:please|could you|can you) )?repeat(?: that| it| the question)?(?: please)?|say (?:it|that) again(?: please)?|(?:फिर|फेर|दोबारा|दुबारा|पुनः) (?:से )?(?:बोलिए|बोलिये|बताइए|बताइये|बताईं|बोलीं|कहू|कहियौ|कहिए|समझाइए)(?: जी)?|(?:फेरु|फेर) (?:कहू|कहियौ|बुझाउ)|(?:phir|fir|fer|dobara)(?: se)? (?:boliye|bataiye|batain|bolo|samjhaiye))$/iu;
const WAIT_REQUEST = /^(?:\b(?:one|a|1) (?:second|minute|moment)\b|(?:just )?(?:a|one) sec|wait(?: a minute| a moment)?(?: please)?|hold on(?: please)?|hello|हेलो|हैलो|(?:एक|1|एगो) (?:मिनट|सेकंड)(?: रुकिए| रुकीं| रुकू)?|(?:रुकिए|रुकीं|रुकू)(?: जरा| ज़रा)?|ek (?:minute|minat|second))$/iu;
const YEAR_ONLY = /^(?:(?:about |around |approximately )?(?:(?:one|1|a) year|(?:twelve|12) months)(?: (?:roughly|in total))?|(?:लगभग |करीब )?(?:एक साल|एगो साल|एक बरस|बारह महीने|बारह महीना|बारह मास)|(?:(?:lagbhag|kareeb) )?(?:(?:ek|ego|1) (?:saal|sal|baras)|barah (?:mahine|mahina)))$/iu;

export function isRepeatRequest(fact: FactId, text: string): boolean {
  const words = text.normalize("NFC").replace(TURN_WORDS, " ").trim().replace(SPACES, " ");
  return REPEAT_REQUEST.test(words) || WAIT_REQUEST.test(words) || (fact === "weeks" && YEAR_ONLY.test(words));
}