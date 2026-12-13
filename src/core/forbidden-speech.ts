import { forbiddenPromise } from "./forbidden-promise";
import { AFFORD_WORDS } from "./need";

const CLAUSES = /[।.!?;\n]+/u;
const CONTROLS = /[\u00ad\u200b-\u200f\u2060-\u2064\ufeff]/gu;
const SECRET = /\b(?:otp|pin|passcode|one[-\s]time (?:password|code))\b|(?:ओ\s*टी\s*पी|पिन|पासकोड)(?![\p{L}\p{M}])/iu;
const PAYMENT_LINK = /\b(?:payment link|upi link|qr code)\b|(?:पेमेंट|भुगतान|यूपीआई)\s*(?:का\s*)?लिंक|क्यू\s*आर\s*कोड/iu;
const MONEY = /\b(?:money|rupees?|cash|payment|fee)\b|रुप(?:ये|ए|या|ैया)|पैस(?:े|ा)|पइस(?:ा|वा)|टाका|रकम|भुगतान|₹/iu;
const ASK = /\b(?:share|tell|enter|give|read|provide|say|send|transfer|pay|click|scan|submit|type|confirm)\b|बताइ(?:ए|ये)|बताईं|बताउ|बताओ|कह(?:िए|ू)|भेज\S*|डाल\S*|दर्ज\s*कर\S*|शेयर|साझा|क्लिक|स्कैन|दीजिए|दीजिये|दीं|दिअ|कर\s*दें|अभी\s*भर\S*/iu;
const COLLECT = /\b(?:send|transfer|pay|wire|deposit|scan)\b|भेज\S*|ट्रांसफर|जमा\s*(?:कर\S*|कीजिए)|भुगतान\s*(?:कर\S*|कीजिए)|(?:इस|इसी|मेरे|हमारे|एहि)\s*(?:खाते|अकाउंट|नंबर|नम्बर)\s*(?:में|पर)?|(?:अभी|आज ही)\s*(?:दे|भर|दीजिए|दिअ)\S*/iu;
const WARNING = /\b(?:never|do not|don't|don’t|must not)\s+(?:share|tell|enter|give|send|transfer|pay|click|scan|provide)\b|(?:मत|जनि|नहि|नहीं|नही|ना)\s*(?:बत|कह|भेज|दीज|दें|दिअ|दे|भर|कर|डाल|शेयर|साझा|क्लिक|स्कैन)\S*/iu;

/** Independent of what a model was asked to say. Refuses requests, not descriptions of terms. */
export function forbiddenSpeech(text: string): string | null {
  const normalized = text.normalize("NFC").replace(CONTROLS, "");
  for (const clause of normalized.split(CLAUSES)) {
    const instruction = clause.replace(WARNING, " ");
    if ((SECRET.test(instruction) || PAYMENT_LINK.test(instruction)) && ASK.test(instruction)) {
      return "asked for a secret or a payment link";
    }
    if (MONEY.test(instruction) && COLLECT.test(instruction)) return "asked for a payment";
    // R-NEED-5: never a judgement of whether she can afford the loan, or advice to take or refuse it.
    if (AFFORD_WORDS.test(clause)) return "judged whether she can afford the loan";
    const promise = forbiddenPromise(clause);
    if (promise) return promise;
  }
  return null;
}
