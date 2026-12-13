// Fixed lines and canned re-explanations, modelled on the Round 1 Bhojpuri
// examples. Every figure is spelled out via numberToWords so TTS reads it as words.
import { checkFacts, dueDayEnglish, dueDayWord } from "./check-facts";
import { numberToWords } from "./numbers";
import type { FloorFactId, Lang, Loan, Weekday } from "./types";

export interface LineCtx {
  loan: Loan;
  name: string;
  day: string;
  w: (n: number) => string;
}

const MONTHS_PER_YEAR = 12;
const ROUND_TO = 100;
const ROUND_THOUSAND = 1000;
const WEEKS_ROUND = 50;

const DAY_WORDS: Record<Lang, Record<Weekday, string>> = {
  hi: { mon: "सोमवार", tue: "मंगलवार", wed: "बुधवार", thu: "गुरुवार", fri: "शुक्रवार", sat: "शनिवार", sun: "रविवार" },
  bho: { mon: "सोम", tue: "मंगल", wed: "बुध", thu: "बियफे", fri: "सुक", sat: "सनिचर", sun: "एतवार" },
  mai: { mon: "सोम", tue: "मंगल", wed: "बुध", thu: "बृहस्पति", fri: "शुक्र", sat: "शनि", sun: "रवि" },
};

const DAY_NAMES_EN: Record<Weekday, string> = {
  mon: "Monday", tue: "Tuesday", wed: "Wednesday", thu: "Thursday", fri: "Friday", sat: "Saturday", sun: "Sunday",
};

export function dayWord(lang: Lang, day: Weekday): string {
  return DAY_WORDS[lang][day];
}

export function lineCtx(lang: Lang, loan: Loan): LineCtx {
  return {
    loan,
    name: loan.borrowerName.split(" ")[0] ?? loan.borrowerName,
    day: dueDayWord(lang, loan, dayWord(lang, loan.instalmentDay)),
    w: (n) => numberToWords(n, lang),
  };
}

/** Derived figures used to explain a fact another way. */
export function derived(loan: Loan) {
  const nextThousand = (Math.floor(loan.instalment / ROUND_THOUSAND) + 1) * ROUND_THOUSAND;
  return {
    monthly: Math.round((loan.instalment * loan.weeks) / MONTHS_PER_YEAR / ROUND_TO) * ROUND_TO,
    deductions: loan.fee + loan.insurancePremium,
    extra: loan.totalRepayment - loan.principal,
    instalmentThousand: nextThousand,
    instalmentShortOfThousand: nextThousand - loan.instalment,
    instalmentHundreds: Math.floor(loan.instalment / ROUND_TO) * ROUND_TO,
    instalmentRest: loan.instalment % ROUND_TO,
    weeksOverFifty: loan.weeks - WEEKS_ROUND,
    weeksRound: WEEKS_ROUND,
  };
}

type Line = (c: LineCtx) => string;

const factCount = (loan: Loan): number => checkFacts(loan).length;
const COUNT_EN = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];

const HI: Record<string, Line> = {
  greeting: (c) =>
    `प्रणाम ${c.name} जी। यह आपकी जाँच नहीं है, यह हमारे समझाने की जाँच है। हम लोन की ${c.w(factCount(c.loan))} बातें बताएँगे, और हर बात के बाद आप अपने शब्दों में बताइए।`,
  "explain.cash_in_hand": (c) =>
    `लोन ${c.w(c.loan.principal)} रुपये का है, लेकिन हाथ में ${c.w(c.loan.cashInHand)} रुपये मिलेंगे। ${c.w(c.loan.fee)} रुपये फीस और ${c.w(c.loan.insurancePremium)} रुपये बीमा कटकर।`,
  "ask.cash_in_hand": () => "अपने शब्दों में बताइए, हाथ में कितने पैसे मिलेंगे?",
  "explain.instalment": (c) => `हर हफ्ते ${c.w(c.loan.instalment)} रुपये की किस्त भरनी है, हर ${c.day} को।`,
  "ask.instalment": () => "अपने शब्दों में बताइए, हर हफ्ते कितना भरना है, और किस दिन?",
  "explain.weeks": (c) => `यह किस्त ${c.w(c.loan.weeks)} हफ्ते तक भरनी है, यानी लगभग एक साल।`,
  "ask.weeks": () => "अपने शब्दों में बताइए, कितने हफ्ते तक किस्त भरनी है?",
  "explain.total": (c) =>
    `सब मिलाकर आपको ${c.w(c.loan.totalRepayment)} रुपये लौटाने हैं। यह लोन से ${c.w(derived(c.loan).extra)} रुपये ज़्यादा है।`,
  "ask.total": () => "अपने शब्दों में बताइए, कुल मिलाकर कितना लौटाना है?",
  "explain.insurance": (c) =>
    `${c.w(c.loan.insurancePremium)} रुपये का बीमा है। भगवान न करे, अगर आप न रहें, तो बाकी लोन माफ़ हो जाएगा। घरवालों को एक पैसा भी नहीं भरना पड़ेगा।`,
  "ask.insurance": () => "अपने शब्दों में बताइए, अगर आप न रहें तो लोन का क्या होगा?",
  "explain.penalty": (c) =>
    `अगर किसी हफ्ते किस्त छूट जाए, तो हर छूटे हफ्ते पर ${c.w(c.loan.latePenaltyPerWeek)} रुपये जुर्माना लगेगा। इससे ज़्यादा कोई नहीं माँग सकता।`,
  "ask.penalty": () => "अपने शब्दों में बताइए, किस्त छूटने पर कितना जुर्माना लगेगा?",
  pass: () => "बिल्कुल सही।",
  speak_up: () => "थोड़ा ज़ोर से बोलिए।",
  come_closer: () => "फ़ोन मुँह के पास लाइए।",
  only_you: (c) => `सिर्फ़ ${c.name} जी बोलिए।`,
  branch_review: () => "कोई बात नहीं, ब्रांच से कोई आकर और समझाएगा।",
  all_passed: (c) =>
    `आपको सब बात समझ में आ गई। आप ${c.w(c.loan.coolingOffDays)} दिन तक मना कर सकती हैं।`,
  ask_again: () => "चलिए, फिर से उसी बात पर आते हैं।",
  own_words: () => "अपने शब्दों में बताइए।",
  say_again: () => "ठीक से सुनाई नहीं दिया। एक बार फिर, धीरे-धीरे बोलिए।",
  "ask_half.instalment.day": (c) => `रकम सही है। किस्त हर ${c.day} को भरनी है। ${HALF_QUESTION.hi.day}`,
  "ask_half.instalment.amount": (c) =>
    `दिन सही है। हर हफ्ते ${c.w(c.loan.instalment)} रुपये भरने हैं। ${HALF_QUESTION.hi.amount}`,
};

const BHO: Record<string, Line> = {
  greeting: (c) =>
    `प्रणाम ${c.name} जी। ई रउआ के जाँच ना ह, हमरा समझावे के जाँच ह। हम लोन के ${c.w(factCount(c.loan))} गो बात बताइब, आ हर बात के बाद रउआ अपना तरह से बताईं।`,
  "explain.cash_in_hand": (c) =>
    `लोन ${c.w(c.loan.principal)} के बा, बाकिर हाथ में ${c.w(c.loan.cashInHand)} मिली। ${c.w(c.loan.fee)} फीस आ ${c.w(c.loan.insurancePremium)} बीमा कट के।`,
  "ask.cash_in_hand": () => "अपना तरह से बताईं, हाथ में केतना पइसा मिली?",
  "explain.instalment": (c) => `हर हफ्ता ${c.w(c.loan.instalment)} रुपया के किस्त भरे के बा, हर ${c.day} के।`,
  "ask.instalment": () => "अपना तरह से बताईं, हर हफ्ता केतना भरे के बा, आ कौन दिन?",
  "explain.weeks": (c) => `ई किस्त ${c.w(c.loan.weeks)} हफ्ता ले भरे के बा, मतलब लगभग एक साल।`,
  "ask.weeks": () => "अपना तरह से बताईं, केतना हफ्ता ले किस्त भरे के बा?",
  "explain.total": (c) =>
    `सब मिला के रउआ के ${c.w(c.loan.totalRepayment)} रुपया लौटावे के बा। ई लोन से ${c.w(derived(c.loan).extra)} रुपया ढेर बा।`,
  "ask.total": () => "अपना तरह से बताईं, सब मिला के केतना लौटावे के बा?",
  "explain.insurance": (c) =>
    `${c.w(c.loan.insurancePremium)} रुपया के बीमा बा। भगवान ना करस, अगर रउआ ना रहब, त बाकी लोन माफ हो जाई। घरवाला के एको पइसा ना भरे के पड़ी।`,
  "ask.insurance": () => "अपना तरह से बताईं, अगर रउआ ना रहब त लोन के का होई?",
  "explain.penalty": (c) =>
    `अगर कौनो हफ्ता किस्त छूट जाई, त हर छूटल हफ्ता पर ${c.w(c.loan.latePenaltyPerWeek)} रुपया जुर्माना लागी। ओकरा से ढेर केहू ना माँग सकेला।`,
  "ask.penalty": () => "अपना तरह से बताईं, किस्त छूट गइला पर केतना जुर्माना लागी?",
  pass: () => "बिल्कुल सही।",
  speak_up: () => "तनिक जोर से बोलीं।",
  come_closer: () => "फोन मुँह के लगे ले आईं।",
  only_you: (c) => `खाली ${c.name} जी बोलीं।`,
  branch_review: () => "कौनो बात ना, ब्रांच से केहू आ के अउरी समझाई।",
  all_passed: (c) =>
    `रउआ के सब बात समझ में आ गइल। रउआ ${c.w(c.loan.coolingOffDays)} दिन ले मना कर सकत बानी।`,
  ask_again: () => "चलीं, फेर से ओही बात पर आवल जाव।",
  own_words: () => "अपना शब्द में बताईं।",
  say_again: () => "ठीक से सुनाई ना दिहल। एक बेर फेर, धीरे-धीरे बोलीं।",
  "ask_half.instalment.day": (c) => `रकम सही बा। किस्त हर ${c.day} के भरे के बा। ${HALF_QUESTION.bho.day}`,
  "ask_half.instalment.amount": (c) =>
    `दिन सही बा। हर हफ्ता ${c.w(c.loan.instalment)} रुपया भरे के बा। ${HALF_QUESTION.bho.amount}`,
};

const MAI: Record<string, Line> = {
  greeting: (c) =>
    `प्रणाम ${c.name} जी। ई अहाँक जाँच नहि अछि, हमर बुझेबाक जाँच अछि। हम लोनक ${c.w(factCount(c.loan))} टा गप कहब, आ सब गपक बाद अहाँ अपन शब्द मे कहू।`,
  "explain.cash_in_hand": (c) =>
    `लोन ${c.w(c.loan.principal)} टाकाक अछि, मुदा हाथ मे ${c.w(c.loan.cashInHand)} टाका भेटत। ${c.w(c.loan.fee)} टाका फीस आ ${c.w(c.loan.insurancePremium)} टाका बीमा कटि कऽ।`,
  "ask.cash_in_hand": () => "अहाँ अपन शब्द मे कहू, हाथ मे कतेक पाइ भेटत?",
  "explain.instalment": (c) => `हर हफ्ता ${c.w(c.loan.instalment)} टाकाक किस्त देबाक अछि, हर ${c.day} दिन।`,
  "ask.instalment": () => "अहाँ अपन शब्द मे कहू, हर हफ्ता कतेक देबाक अछि, आ कोन दिन?",
  "explain.weeks": (c) => `ई किस्त ${c.w(c.loan.weeks)} हफ्ता धरि देबाक अछि, माने करीब एक साल।`,
  "ask.weeks": () => "अहाँ अपन शब्द मे कहू, कतेक हफ्ता धरि किस्त देबाक अछि?",
  "explain.total": (c) =>
    `सब मिला कऽ अहाँकेँ ${c.w(c.loan.totalRepayment)} टाका घुराबऽ पड़त। ई लोन सँ ${c.w(derived(c.loan).extra)} टाका बेसी अछि।`,
  "ask.total": () => "अहाँ अपन शब्द मे कहू, सब मिला कऽ कतेक घुराबऽ पड़त?",
  "explain.insurance": (c) =>
    `${c.w(c.loan.insurancePremium)} टाकाक बीमा अछि। भगवान नहि करथि, जँ अहाँ नहि रही, तँ बाँकी लोन माफ भऽ जायत। घरक लोक केँ एको पाइ नहि भरय पड़तनि।`,
  "ask.insurance": () => "अहाँ अपन शब्द मे कहू, जँ अहाँ नहि रही तँ लोनक की होयत?",
  "explain.penalty": (c) =>
    `जँ कोनो हफ्ता किस्त छुटि जाय, तँ हर छुटल हफ्ता पर ${c.w(c.loan.latePenaltyPerWeek)} टाका जुर्माना लागत। एहि सँ बेसी केओ नहि माँगि सकैत अछि।`,
  "ask.penalty": () => "अहाँ अपन शब्द मे कहू, किस्त छुटला पर कतेक जुर्माना लागत?",
  pass: () => "एकदम ठीक।",
  speak_up: () => "कनी जोर सँ बाजू।",
  come_closer: () => "फोन मुँहक लग आनू।",
  only_you: (c) => `खाली ${c.name} जी बाजू।`,
  branch_review: () => "कोनो बात नहि, ब्रांच सँ केओ आबि कऽ आओर बुझाओत।",
  all_passed: (c) =>
    `अहाँकेँ सब गप बुझा गेल। अहाँ ${c.w(c.loan.coolingOffDays)} दिन धरि मना कऽ सकैत छी।`,
  ask_again: () => "चलू, फेर सँ ओही गप पर अबैत छी।",
  own_words: () => "अपन शब्द मे कहू।",
  say_again: () => "नीक जकाँ सुनाइ नहि पड़ल। एक बेर फेर, धीरे-धीरे बाजू।",
  "ask_half.instalment.day": (c) => `रकम ठीक अछि। किस्त हर ${c.day} दिन देबाक अछि। ${HALF_QUESTION.mai.day}`,
  "ask_half.instalment.amount": (c) =>
    `दिन ठीक अछि। हर हफ्ता ${c.w(c.loan.instalment)} टाका देबाक अछि। ${HALF_QUESTION.mai.amount}`,
};

export const HALF_QUESTION: Record<Lang, { day: string; amount: string }> = {
  hi: { day: "अब बताइए, किस्त किस दिन भरनी है?", amount: "अब बताइए, हर हफ्ते कितना भरना है?" },
  bho: { day: "अब बताईं, किस्त कौन दिन भरे के बा?", amount: "अब बताईं, हर हफ्ता केतना भरे के बा?" },
  mai: { day: "आब कहू, किस्त कोन दिन देबाक अछि?", amount: "आब कहू, हर हफ्ता कतेक देबाक अछि?" },
};

export const LINES: Record<Lang, Record<string, Line>> = { hi: HI, bho: BHO, mai: MAI };

/** Re-explanation keys: a fact, or one half of the two-part instalment fact. */
export type ReexplainKey = FloorFactId | "instalment.day" | "instalment.amount";

type Variants = readonly [Line, Line];

const REEXPLAIN_HI: Record<ReexplainKey, Variants> = {
  cash_in_hand: [
    (c) =>
      `${c.w(c.loan.principal)} में से ${c.w(c.loan.fee)} रुपये फीस और ${c.w(c.loan.insurancePremium)} रुपये बीमा पहले ही कट जाएगा। बाकी ${c.w(c.loan.cashInHand)} रुपये आपके हाथ में आएँगे।`,
    (c) =>
      `पूरे ${c.w(c.loan.principal)} हाथ में नहीं आएँगे। ${c.w(derived(c.loan).deductions)} रुपये कटेंगे, तो हाथ में ${c.w(c.loan.cashInHand)} रुपये।`,
  ],
  instalment: [
    (c) =>
      `महीने में लगभग ${c.w(derived(c.loan).monthly)} होता है, लेकिन भरना हर हफ्ते है: ${c.w(c.loan.instalment)} रुपये, हर ${c.day} को।`,
    (c) =>
      `${c.w(derived(c.loan).instalmentHundreds)} और ऊपर से ${c.w(derived(c.loan).instalmentRest)}, यानी ${c.w(c.loan.instalment)} रुपये। यह हर हफ्ते ${c.day} के दिन देना है।`,
  ],
  "instalment.amount": [
    (c) => `हर हफ्ते की किस्त ${c.w(c.loan.instalment)} रुपये है, महीने में लगभग ${c.w(derived(c.loan).monthly)}।`,
    (c) =>
      `${c.w(derived(c.loan).instalmentThousand)} से ${c.w(derived(c.loan).instalmentShortOfThousand)} रुपये कम, यानी ${c.w(c.loan.instalment)} रुपये, हर हफ्ते।`,
  ],
  "instalment.day": [
    (c) => `किस्त हफ्ते में एक दिन भरनी है, और वह दिन ${c.day} है।`,
    (c) => `हर हफ्ते जब ${c.day} आए, उसी दिन किस्त देनी है।`,
  ],
  weeks: [
    (c) => `${c.w(c.loan.weeks)} हफ्ते मतलब एक साल। हर हफ्ते एक किस्त, कुल ${c.w(c.loan.weeks)} किस्तें।`,
    (c) =>
      derived(c.loan).weeksOverFifty > 0
        ? `${c.w(derived(c.loan).weeksRound)} हफ्ते और ${c.w(derived(c.loan).weeksOverFifty)} हफ्ते और, यानी ${c.w(c.loan.weeks)} हफ्ते।`
        : `हर हफ्ते एक किस्त, और कुल ${c.w(c.loan.weeks)} किस्तें। यानी ${c.w(c.loan.weeks)} हफ्ते।`,
  ],
  total: [
    (c) =>
      `हर हफ्ते ${c.w(c.loan.instalment)}, ${c.w(c.loan.weeks)} हफ्ते तक। सब जोड़कर ${c.w(c.loan.totalRepayment)} रुपये।`,
    (c) =>
      `${c.w(c.loan.principal)} का लोन, ऊपर से ${c.w(derived(c.loan).extra)}। कुल ${c.w(c.loan.totalRepayment)} रुपये लौटाने हैं।`,
  ],
  insurance: [
    () => "बीमा एक सुरक्षा है। अगर आप न रहें, तो बीमा बाकी लोन भर देगा। घरवालों पर कोई कर्ज़ा नहीं रहेगा।",
    () => "सोचिए, भगवान न करे, कुछ हो जाए। तब लोन खत्म। बच्चों को एक पैसा भी नहीं भरना पड़ेगा।",
  ],
  penalty: [
    (c) =>
      `एक हफ्ता छूटा तो ${c.w(c.loan.latePenaltyPerWeek)} रुपये ऊपर से। दो हफ्ते छूटे तो ${c.w(c.loan.latePenaltyPerWeek * 2)}।`,
    (c) => `हर छूटे हफ्ते पर सिर्फ़ ${c.w(c.loan.latePenaltyPerWeek)} रुपये, इससे ज़्यादा कुछ नहीं।`,
  ],
};

const REEXPLAIN_BHO: Record<ReexplainKey, Variants> = {
  cash_in_hand: [
    (c) =>
      `${c.w(c.loan.principal)} में से ${c.w(c.loan.fee)} फीस आ ${c.w(c.loan.insurancePremium)} बीमा पहिलहीं कट जाई। बाकी ${c.w(c.loan.cashInHand)} रउआ हाथ में आई।`,
    (c) =>
      `पूरा ${c.w(c.loan.principal)} हाथ में ना आई। ${c.w(derived(c.loan).deductions)} रुपया कटी, त हाथ में ${c.w(c.loan.cashInHand)}।`,
  ],
  instalment: [
    (c) =>
      `महीना में लगभग ${c.w(derived(c.loan).monthly)} होला, बाकिर भरे के हर हफ्ता बा: ${c.w(c.loan.instalment)} रुपया, हर ${c.day} के।`,
    (c) =>
      `${c.w(derived(c.loan).instalmentHundreds)} आ ऊपर से ${c.w(derived(c.loan).instalmentRest)}, मतलब ${c.w(c.loan.instalment)} रुपया। ई हर हफ्ता ${c.day} के दिन देवे के बा।`,
  ],
  "instalment.amount": [
    (c) => `हर हफ्ता के किस्त ${c.w(c.loan.instalment)} रुपया बा, महीना में लगभग ${c.w(derived(c.loan).monthly)}।`,
    (c) =>
      `${c.w(derived(c.loan).instalmentThousand)} से ${c.w(derived(c.loan).instalmentShortOfThousand)} रुपया कम, मतलब ${c.w(c.loan.instalment)} रुपया, हर हफ्ता।`,
  ],
  "instalment.day": [
    (c) => `किस्त हफ्ता में एक दिन भरे के बा, आ ऊ दिन ${c.day} ह।`,
    (c) => `हर हफ्ता जब ${c.day} आवे, ओही दिन किस्त देवे के बा।`,
  ],
  weeks: [
    (c) => `${c.w(c.loan.weeks)} हफ्ता मतलब एक साल। हर हफ्ता एक किस्त, कुल ${c.w(c.loan.weeks)} किस्त।`,
    (c) =>
      derived(c.loan).weeksOverFifty > 0
        ? `${c.w(derived(c.loan).weeksRound)} हफ्ता आ ${c.w(derived(c.loan).weeksOverFifty)} हफ्ता अउरी, मतलब ${c.w(c.loan.weeks)} हफ्ता।`
        : `हर हफ्ता एगो किस्त, आ कुल ${c.w(c.loan.weeks)} किस्त। मतलब ${c.w(c.loan.weeks)} हफ्ता।`,
  ],
  total: [
    (c) =>
      `हर हफ्ता ${c.w(c.loan.instalment)}, ${c.w(c.loan.weeks)} हफ्ता ले। सब जोड़ के ${c.w(c.loan.totalRepayment)} रुपया।`,
    (c) =>
      `${c.w(c.loan.principal)} के लोन, ऊपर से ${c.w(derived(c.loan).extra)}। कुल ${c.w(c.loan.totalRepayment)} रुपया लौटावे के बा।`,
  ],
  insurance: [
    () => "बीमा एगो सुरक्षा ह। रउआ ना रहब त बीमा वाला बाकी लोन भर दी। घरवाला पर कौनो कर्जा ना रही।",
    () => "सोचीं, भगवान ना करस, कुछ हो जाव। तब लोन खतम। बच्चा लोग के एको पइसा ना भरे के पड़ी।",
  ],
  penalty: [
    (c) =>
      `एक हफ्ता छूटल त ${c.w(c.loan.latePenaltyPerWeek)} रुपया ऊपर से। दू हफ्ता छूटल त ${c.w(c.loan.latePenaltyPerWeek * 2)}।`,
    (c) => `हर छूटल हफ्ता पर खाली ${c.w(c.loan.latePenaltyPerWeek)} रुपया, ओकरा से ढेर कुछ ना।`,
  ],
};

const REEXPLAIN_MAI: Record<ReexplainKey, Variants> = {
  cash_in_hand: [
    (c) =>
      `${c.w(c.loan.principal)} मे सँ ${c.w(c.loan.fee)} टाका फीस आ ${c.w(c.loan.insurancePremium)} टाका बीमा पहिनहि कटि जायत। बाँकी ${c.w(c.loan.cashInHand)} टाका अहाँक हाथ मे आओत।`,
    (c) =>
      `पूरा ${c.w(c.loan.principal)} हाथ मे नहि आओत। ${c.w(derived(c.loan).deductions)} टाका कटत, तँ हाथ मे ${c.w(c.loan.cashInHand)}।`,
  ],
  instalment: [
    (c) =>
      `महीना मे करीब ${c.w(derived(c.loan).monthly)} होइत अछि, मुदा देबाक अछि हर हफ्ता: ${c.w(c.loan.instalment)} टाका, हर ${c.day} दिन।`,
    (c) =>
      `${c.w(derived(c.loan).instalmentHundreds)} आ ऊपर सँ ${c.w(derived(c.loan).instalmentRest)}, माने ${c.w(c.loan.instalment)} टाका। ई हर हफ्ता ${c.day} दिन देबाक अछि।`,
  ],
  "instalment.amount": [
    (c) => `हर हफ्ताक किस्त ${c.w(c.loan.instalment)} टाका अछि, महीना मे करीब ${c.w(derived(c.loan).monthly)}।`,
    (c) =>
      `${c.w(derived(c.loan).instalmentThousand)} सँ ${c.w(derived(c.loan).instalmentShortOfThousand)} टाका कम, माने ${c.w(c.loan.instalment)} टाका, हर हफ्ता।`,
  ],
  "instalment.day": [
    (c) => `किस्त हफ्ता मे एक दिन देबाक अछि, आ ओ दिन ${c.day} अछि।`,
    (c) => `हर हफ्ता जखन ${c.day} आबय, ओही दिन किस्त देबाक अछि।`,
  ],
  weeks: [
    (c) => `${c.w(c.loan.weeks)} हफ्ता माने एक साल। हर हफ्ता एक किस्त, कुल ${c.w(c.loan.weeks)} किस्त।`,
    (c) =>
      derived(c.loan).weeksOverFifty > 0
        ? `${c.w(derived(c.loan).weeksRound)} हफ्ता आ ${c.w(derived(c.loan).weeksOverFifty)} हफ्ता आओर, माने ${c.w(c.loan.weeks)} हफ्ता।`
        : `हर हफ्ता एक किस्त, आ कुल ${c.w(c.loan.weeks)} किस्त। माने ${c.w(c.loan.weeks)} हफ्ता।`,
  ],
  total: [
    (c) =>
      `हर हफ्ता ${c.w(c.loan.instalment)}, ${c.w(c.loan.weeks)} हफ्ता धरि। सब जोड़ि कऽ ${c.w(c.loan.totalRepayment)} टाका।`,
    (c) =>
      `${c.w(c.loan.principal)} क लोन, ऊपर सँ ${c.w(derived(c.loan).extra)}। कुल ${c.w(c.loan.totalRepayment)} टाका घुराबऽ पड़त।`,
  ],
  insurance: [
    () => "बीमा एकटा सुरक्षा अछि। जँ अहाँ नहि रही, तँ बीमा बाँकी लोन भरि देत। घरक लोक पर कोनो करजा नहि रहत।",
    () => "सोचू, भगवान नहि करथि, किछु भऽ जाय। तखन लोन खतम। बच्चा सभ केँ एको पाइ नहि भरय पड़तनि।",
  ],
  penalty: [
    (c) =>
      `एक हफ्ता छुटल तँ ${c.w(c.loan.latePenaltyPerWeek)} टाका ऊपर सँ। दू हफ्ता छुटल तँ ${c.w(c.loan.latePenaltyPerWeek * 2)}।`,
    (c) => `हर छुटल हफ्ता पर खाली ${c.w(c.loan.latePenaltyPerWeek)} टाका, एहि सँ बेसी किछु नहि।`,
  ],
};

export const REEXPLAIN: Record<Lang, Record<ReexplainKey, Variants>> = {
  hi: REEXPLAIN_HI,
  bho: REEXPLAIN_BHO,
  mai: REEXPLAIN_MAI,
};

export const ENGLISH: Record<string, (loan: Loan) => string> = {
  greeting: (l) =>
    `Greetings ${l.borrowerName}. This is not a test of you; it is a test of how well we explain. We will tell you ${COUNT_EN[factCount(l)] ?? factCount(l)} things about the loan; after each, tell it back in your own words.`,
  "explain.cash_in_hand": (l) =>
    `The loan is ₹${l.principal}, but you will get ₹${l.cashInHand} in hand, after ₹${l.fee} fee and ₹${l.insurancePremium} insurance are cut.`,
  "ask.cash_in_hand": () => "In your own words, how much money will you get in hand?",
  "explain.instalment": (l) => `Every week you pay an instalment of ₹${l.instalment}, every ${dueDayEnglish(l, DAY_NAMES_EN[l.instalmentDay])}.`,
  "ask.instalment": () => "In your own words, how much do you pay each week, and on which day?",
  "explain.weeks": (l) => `You pay this instalment for ${l.weeks} weeks, about one year.`,
  "ask.weeks": () => "In your own words, for how many weeks do you pay?",
  "explain.total": (l) =>
    `In all you repay ₹${l.totalRepayment}. That is ₹${l.totalRepayment - l.principal} more than the loan.`,
  "ask.total": () => "In your own words, how much do you repay in total?",
  "explain.insurance": (l) =>
    `There is ₹${l.insurancePremium} of insurance. God forbid, if you are no more, the rest of the loan is waived. Your family pays nothing.`,
  "ask.insurance": () => "In your own words, what happens to the loan if you are no more?",
  "explain.penalty": (l) =>
    `If you miss a week, a ₹${l.latePenaltyPerWeek} penalty applies per missed week. Nobody can ask for more.`,
  "ask.penalty": () => "In your own words, what is the penalty for a missed instalment?",
  pass: () => "Exactly right.",
  speak_up: () => "Please speak a little louder.",
  come_closer: () => "Please bring the phone close to your mouth.",
  only_you: (l) => `Only ${l.borrowerName} should speak.`,
  branch_review: () => "No problem, someone from the branch will come and explain further.",
  all_passed: (l) => `You have understood everything. You can still refuse within ${l.coolingOffDays} days.`,
  ask_again: () => "Let us come back to the same point.",
  own_words: () => "Please tell it in your own words.",
  say_again: () => "I did not hear that clearly. Please say it once more, slowly.",
  "ask_half.instalment.day": (l) => `The amount is right. The instalment is due every ${l.instalmentDay}. Now, on which day do you pay?`,
  "ask_half.instalment.amount": (l) =>
    `The day is right. You pay ₹${l.instalment} each week. Now, how much do you pay each week?`,
};
