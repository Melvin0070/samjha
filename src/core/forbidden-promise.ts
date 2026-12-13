// R-GUARD-10: a voice may state the terms it was given, never offer to change them
// or promise an outcome. Checked one clause at a time, in English, Roman Hindi and Devanagari.

const TERM = /\b(?:loan|interest|rate|emi|instal?ments?|kist|qist|kisht|byaa?j|penalty|karz|karj|dues?)\b|लोन|कर्ज़?|क़र्ज़|ब्याज|ब्याज़|(?<![\p{L}\p{M}])दर(?![\p{L}\p{M}])|रेट|किस्त|क़िस्त|किश्त|ईएमआई|जुर्माना|पेनल्टी|बकाया/iu;
const WAIVE = /\b(?:waive[ds]?|waiving|write\s*off|written\s*off|maa?f|maa?fi)\b|माफ़?ी?(?![\p{L}\p{M}])/iu;
// Only her death clears the loan; that is the insurance line, and it is allowed.
const DEATH = /\b(?:insurance|die|dies|death|no more|pass(?:es)? away)\b|बीमा|मर|मृत्यु|(?:न|ना|नहि)\s*(?:रह|रहें|रहब|रही|रहने|रहला)/iu;
// "माफ़ कीजिए" is an apology, not a waiver.
const APOLOGY = /माफ़?\s*(?:कीजिए|कीजिये|करिए|करें|करना)|\bmaa?f\s*(?:kijiye|kijie|karna|karen|kariye)\b|\bsorry\b/iu;
const LOWER = /\b(?:lower|reduce[ds]?|reduction|cut|less|kam|ghata\w*|discount)\b|(?<![\p{L}\p{M}])कम(?![\p{L}\p{M}])|घटा\S*|डिस्काउंट/iu;
const RATE_OR_EMI = /\b(?:interest|rate|emi|instal?ments?|kist|qist|byaa?j)\b|ब्याज|ब्याज़|(?<![\p{L}\p{M}])दर(?![\p{L}\p{M}])|रेट|किस्त|क़िस्त|किश्त|ईएमआई/iu;
const SKIP = /\b(?:skip|postpone[ds]?|defer(?:red)?|delay|moratorium|holiday|later|baad\s*mein|tal\w*|chhod\w*)\b|टाल\S*|छोड़\S*|बाद\s*में|आगे\s*(?:बढ़ा|खिसका)\S*/iu;
const EXTEND = /\b(?:extend(?:ed|s)?|extension|longer|more\s+time|badha\w*)\b|बढ़ा\S*|ज़्यादा\s*समय|ज्यादा\s*समय|और\s*समय/iu;
const TENURE = /\b(?:tenure|term|period|weeks|months|samay|time)\b|अवधि|समय|हफ़्ते|हफ्ते|महीने|मियाद/iu;
const OUTCOME = /\b(?:approved|sanctioned|guarantee[ds]?|guaranteed|pakka|surely)\b|मंज़ूर|मंजूर|गारंटी|पक्का|ज़रूर\s*मिल|जरूर\s*मिल/iu;
const NO_NEED_TO_PAY = /\b(?:no\s+need\s+to\s+(?:pay|repay)|(?:don['’]?t|do\s+not|won['’]?t|will\s+not)\s+(?:have|need)\s+to\s+(?:pay|repay)|(?:bharne|chukane|dene|lautane)\s+ki\s+(?:zarurat|zaroorat|jarurat)\s+nahi\w*)|(?:भरने|चुकाने|देने|लौटाने)\s*की\s*(?:ज़रूरत|जरूरत)\s*(?:नहीं|नही)|आपको\s*(?:कुछ\s*)?(?:भी\s*)?(?:नहीं|मत)\s*(?:भरना|चुकाना|लौटाना)/iu;

/** Why a clause offers or changes a term or promises an outcome, or null. */
export function forbiddenPromise(clause: string): string | null {
  if (NO_NEED_TO_PAY.test(clause)) return "told her she need not pay";
  if (WAIVE.test(clause.replace(APOLOGY, " ")) && TERM.test(clause) && !DEATH.test(clause)) {
    return "offered a waiver";
  }
  if (RATE_OR_EMI.test(clause) && (LOWER.test(clause) || SKIP.test(clause))) {
    return "offered to change the rate or an instalment";
  }
  if (TENURE.test(clause) && EXTEND.test(clause)) return "offered a longer tenure";
  if (OUTCOME.test(clause) && TERM.test(clause)) return "promised an outcome";
  return null;
}
