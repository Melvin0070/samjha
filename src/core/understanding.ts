import { numberToWords, parseNumbers } from "./numbers";
import type { FactId, Lang, Loan } from "./types";

/**
 * R-FACT-5, R-FACT-6, R-FACT-8..11: the questions of the signing check that
 * test understanding and not memory. Every reading here is a fixed rule over
 * her words; no model decides whether a reason was shown.
 */

/** A question asked after a fact has passed, before the next fact. */
export type ProbeKind = "why" | "cost" | "why_not" | "insurance_why";

/** The fact after whose pass each probe is asked. The what-if replaces the penalty question itself. */
export const PROBE_AFTER: Partial<Record<FactId, ProbeKind>> = {
  cash_in_hand: "why",
  total: "cost",
  penalty: "why_not",
};

/** Weeks missed in the first what-if case; each miss asks the next number of weeks (R-FACT-10). */
export const FIRST_WHATIF_WEEKS = 2;
/** The wrong demand in the why-not question is this many weeks of penalty for one week missed. */
const WRONG_DEMAND_MULTIPLE = 4;
/** The second why-not case: a bigger wrong demand for two weeks. */
const SECOND_DEMAND_MULTIPLE = 10;
/** The other borrower's loan in the second why case. */
const OTHER_LOAN = 25000;

export type ReasonReading =
  /** A reason that answers the question. */
  | "shown"
  /** Only yes, no or okay. */
  | "bare"
  /** A figure, even the right one, with no reason. */
  | "figure_only"
  /** She refused the wrong demand but said nothing about why. */
  | "no_reason"
  /** She thinks the whole loan comes to her hand, or nothing is cut. */
  | "full_amount"
  /** She would pay a demand above the penalty. */
  | "would_pay"
  | "unclear";

export type WhatIfReading = "right" | "per_week" | "wrong" | "no_figure";

const SEPARATORS = /[^\p{L}\p{M}\p{N}\s]+/gu;
const SPACES = /\s+/gu;
const BARE = /^(?:(?:हाँ|हां|हँ|हा|जी|हाँ जी|हां जी|नहीं|नही|नहि|ना|नै|ठीक है|ठीक|अच्छा|हम्म|yes|no|ok|okay|haan|han|nahi|na|theek hai)\s*)+$/u;
const REASON_CUT = /फीस|फ़ीस|fee|कट|काट|कटौती|बीमा|बिमा|इंश्योरेंस|insurance|bima|beema|चार्ज|charge|खर्च|खरच|deduct|kat|kaat/iu;
const NO_CUT = /(?:कुछ|किछु|कोनो|कौनो|कोई)?\s*(?:नहीं|नही|ना|नहि|नै)\s*(?:कट|काट)|(?:कट|काट)\S*\s*(?:नहीं|नही|ना|नहि|नै)(?:\s|$)|nothing\s*(?:is\s*)?cut|no\s*(?:fee|cut)/iu;
const FULL = /पूरा|पूरे|पूरी|पुरा|सब\s*(?:पैसा|पइसा|टाका)|full|whole|poora|pura/iu;
const LESS = /कम|घट|less|kam/iu;
const REFUSE = /(?:^|\s)(?:नहीं|नही|नहि|ना|नै|no|never|मना|कभी\s*नहीं|कहियो\s*नहि|कबो\s*ना)(?:\s|$)|ना\s*देब|नहि\s*देब|नहीं\s*दूँगी|नहीं\s*दूंगी|won['’]?t|will\s*not|refuse/iu;
const PAY = /(?:दूँगी|दूंगी|दे\s*दूँगी|दे\s*दूंगी|देब|देबै|देबैक|दे\s*देब|दऽ\s*देब|i\s*will\s*pay|i['’]ll\s*pay|pay\s*it)/iu;
const DEMAND_REASON = /ज़्यादा|ज्यादा|जादा|बेसी|बेसि|अधिक|सिर्फ़|सिर्फ|खाली|केवल|नियम|ग़लत|गलत|जुर्माना|जुरमाना|more|only|wrong|rule|penalty|ब्रांच|branch|शिकायत|complain/iu;

function clean(text: string): string {
  return text.normalize("NFC").replace(SEPARATORS, " ").replace(SPACES, " ").trim().toLowerCase();
}

/** R-FACT-9, R-FACT-10: the why question (the fee and insurance are cut first). */
export function readWhy(raw: string, loan: Loan, otherCase: boolean): ReasonReading {
  const text = clean(raw);
  if (text === "") return "unclear";
  if (NO_CUT.test(text)) return "full_amount";
  const figures = parseNumbers(text);
  const whole = otherCase ? OTHER_LOAN : loan.principal;
  const hasReason = REASON_CUT.test(text);
  if (hasReason) return "shown";
  if (FULL.test(text) && !LESS.test(text)) return "full_amount";
  // On the other case the question is "will she get all of it?", so a bare yes is the mistake.
  if (otherCase && BARE.test(text) && !REFUSE.test(` ${text} `)) return "full_amount";
  if (BARE.test(text)) return "bare";
  if (figures.length > 0) return figures.includes(whole) && !LESS.test(text) ? "full_amount" : "figure_only";
  return "unclear";
}

/** R-FACT-9, R-FACT-10: the why-not question (a demand above the penalty is refused, and why). */
export function readWhyNot(raw: string, loan: Loan): ReasonReading {
  const text = clean(raw);
  if (text === "") return "unclear";
  const padded = ` ${text} `;
  const refuses = REFUSE.test(padded);
  const pays = PAY.test(text) && !refuses;
  if (pays) return "would_pay";
  if (BARE.test(text)) return refuses ? "bare" : "would_pay";
  const figures = parseNumbers(text);
  const namesPenalty = figures.includes(loan.latePenaltyPerWeek);
  if (refuses && (namesPenalty || DEMAND_REASON.test(text))) return "shown";
  if (refuses) return "no_reason";
  if (figures.length > 0) return "figure_only";
  return "unclear";
}

/** Rupees owed in penalty for this many missed weeks, as the terms are written. */
export function whatIfTarget(loan: Loan, weeks: number): number {
  return loan.latePenaltyPerWeek * weeks;
}

/**
 * R-FACT-6, R-FACT-11: the what-if is graded on her figure by the parser. Only
 * the right total, with at most the weekly penalty and the count beside it, is right.
 */
export function readWhatIf(raw: string, loan: Loan, weeks: number): WhatIfReading {
  const figures = parseNumbers(clean(raw));
  if (figures.length === 0) return "no_figure";
  const target = whatIfTarget(loan, weeks);
  const others = new Set(figures.filter((n) => n !== weeks && n !== loan.latePenaltyPerWeek));
  if (others.size === 1 && others.has(target)) return "right";
  if (others.size === 0 && figures.includes(loan.latePenaltyPerWeek)) return "per_week";
  return "wrong";
}

/** The cost of the loan in rupees: what she repays less what reaches her hand (R-FACT-5). */
export function loanCost(loan: Loan): number {
  return loan.totalRepayment - loan.cashInHand;
}

export function readCost(raw: string, loan: Loan): "shown" | "wrong" {
  const figures = parseNumbers(clean(raw));
  return figures.length === 1 && figures[0] === loanCost(loan) ? "shown" : "wrong";
}

/** When readers disagree across recognisers, the answer counts only if every one of them shows it. */
export function agreed<T extends string>(readings: readonly T[], pass: T): T {
  return readings.find((r) => r !== pass) ?? pass;
}

interface Ctx {
  w: (n: number) => string;
  loan: Loan;
  cuts: string;
}

type Text = (c: Ctx) => string;
type CaseText = (c: Ctx, n: number) => string;

interface UnderstandingLines {
  why: Text;
  whyCase: Text;
  whyFull: Text;
  whyAgain: Text;
  cost: Text;
  costAgain: Text;
  costAfter: Text;
  whatIf: CaseText;
  whatIfPerWeek: Text;
  whatIfAgain: Text;
  whyNot: Text;
  whyNotCase: Text;
  whyNotPay: Text;
  whyNotAgain: Text;
  insuranceWhyChosen: Text;
  insuranceWhyNot: Text;
  noted: Text;
}

const CUTS: Record<Lang, (fee: string, ins: string | null) => string> = {
  hi: (f, i) => (i ? `${f} रुपये फीस और ${i} रुपये बीमा` : `${f} रुपये फीस`),
  bho: (f, i) => (i ? `${f} रुपया फीस आ ${i} रुपया बीमा` : `${f} रुपया फीस`),
  mai: (f, i) => (i ? `${f} टाका फीस आ ${i} टाका बीमा` : `${f} टाका फीस`),
};

const LINES: Record<Lang, UnderstandingLines> = {
  hi: {
    why: (c) => `लोन ${c.w(c.loan.principal)} रुपये का है, फिर हाथ में कम क्यों आएगा?`,
    whyCase: (c) => `अब सोचिए, किसी बहन का लोन ${c.w(OTHER_LOAN)} रुपये का है। क्या उसके हाथ में पूरे ${c.w(OTHER_LOAN)} आएँगे? क्यों?`,
    whyFull: (c) => `पूरे ${c.w(c.loan.principal)} हाथ में नहीं आते। लोन देते समय ही ${c.cuts} कट जाते हैं। जैसे मंडी में अनाज तौलते समय बोरे का वज़न घटा देते हैं।`,
    whyAgain: () => "लोन देने से पहले ही उसमें से फीस और बीमा के पैसे निकाल लिए जाते हैं, बाकी आपके हाथ आता है।",
    cost: (c) => `यह लोन आपको मिलने वाले पैसे से ${c.w(loanCost(c.loan))} रुपये ज़्यादा का पड़ेगा। यही इस लोन की कीमत है। अपने शब्दों में बताइए, इस लोन की कीमत कितने रुपये है?`,
    costAgain: (c) => `आपके हाथ ${c.w(c.loan.cashInHand)} आएँगे और आप कुल ${c.w(c.loan.totalRepayment)} लौटाएँगी। दोनों का फ़र्क ${c.w(loanCost(c.loan))} रुपये है। लोन की कीमत कितनी है?`,
    costAfter: (c) => `बीमा हटने के बाद इस लोन की कीमत ${c.w(loanCost(c.loan))} रुपये है।`,
    whatIf: (c, n) => `मान लीजिए ${c.w(n)} हफ्ते किस्त छूट गई। कुल कितना जुर्माना लगेगा?`,
    whatIfPerWeek: (c) => `${c.w(c.loan.latePenaltyPerWeek)} रुपये एक हफ्ते का जुर्माना है। जितने हफ्ते छूटें, उतनी बार ${c.w(c.loan.latePenaltyPerWeek)} जुड़ते हैं, जैसे दो दिन की मज़दूरी दो बार गिनी जाती है।`,
    whatIfAgain: (c) => `हर छूटे हफ्ते पर ${c.w(c.loan.latePenaltyPerWeek)} रुपये जुर्माना लगता है, हफ्ते गिनकर जोड़िए।`,
    whyNot: (c) => `कोई कहे कि एक हफ्ता छूटा, ${c.w(c.loan.latePenaltyPerWeek * WRONG_DEMAND_MULTIPLE)} रुपये जुर्माना दो। आप देंगी? क्यों, या क्यों नहीं?`,
    whyNotCase: (c) => `अब कोई कहे कि दो हफ्ते छूटे, ${c.w(c.loan.latePenaltyPerWeek * SECOND_DEMAND_MULTIPLE)} रुपये दो। आप देंगी? क्यों?`,
    whyNotPay: (c) => `मत दीजिए। एक हफ्ते का जुर्माना सिर्फ़ ${c.w(c.loan.latePenaltyPerWeek)} रुपये है, इससे ज़्यादा कोई नहीं माँग सकता। जैसे दुकानदार लिखे दाम से ज़्यादा नहीं ले सकता।`,
    whyNotAgain: (c) => `लोन के कागज़ में जुर्माना हफ्ते का ${c.w(c.loan.latePenaltyPerWeek)} रुपये लिखा है। कोई ज़्यादा माँगे तो मना कीजिए और ब्रांच को बताइए।`,
    insuranceWhyChosen: () => "आपने बीमा क्यों चुना? अपने शब्दों में बताइए।",
    insuranceWhyNot: () => "आपने बीमा क्यों नहीं चुना? अपने शब्दों में बताइए।",
    noted: () => "कोई बात नहीं, ब्रांच का कोई व्यक्ति आपसे यह बात फिर समझेगा। आगे चलते हैं।",
  },
  bho: {
    why: (c) => `लोन ${c.w(c.loan.principal)} रुपया के बा, तब हाथ में कम काहे आई?`,
    whyCase: (c) => `अब सोचीं, केहू बहिन के लोन ${c.w(OTHER_LOAN)} रुपया के बा। का ओकरा हाथ में पूरा ${c.w(OTHER_LOAN)} आई? काहे?`,
    whyFull: (c) => `पूरा ${c.w(c.loan.principal)} हाथ में ना आवे। लोन देत घरी ${c.cuts} कट जाला। जइसे मंडी में अनाज तउलत घरी बोरा के वजन घटा देवेला।`,
    whyAgain: () => "लोन देवे से पहिले ओमें से फीस आ बीमा के पइसा निकाल लिहल जाला, बाकी रउआ हाथ आवेला।",
    cost: (c) => `ई लोन रउआ के मिले वाला पइसा से ${c.w(loanCost(c.loan))} रुपया जादा के पड़ी। इहे ई लोन के दाम ह। अपना तरह से बताईं, ई लोन के दाम केतना रुपया बा?`,
    costAgain: (c) => `रउआ हाथ ${c.w(c.loan.cashInHand)} आई आ रउआ कुल ${c.w(c.loan.totalRepayment)} लौटाइब। दुनो के फरक ${c.w(loanCost(c.loan))} रुपया बा। लोन के दाम केतना बा?`,
    costAfter: (c) => `बीमा हटला के बाद ई लोन के दाम ${c.w(loanCost(c.loan))} रुपया बा।`,
    whatIf: (c, n) => `मान लीं ${c.w(n)} हफ्ता किस्त छूट गइल। कुल केतना जुर्माना लागी?`,
    whatIfPerWeek: (c) => `${c.w(c.loan.latePenaltyPerWeek)} रुपया एक हफ्ता के जुर्माना ह। जेतना हफ्ता छूटी, ओतना बेर ${c.w(c.loan.latePenaltyPerWeek)} जुड़ी, जइसे दू दिन के मजूरी दू बेर गिनाला।`,
    whatIfAgain: (c) => `हर छूटल हफ्ता पर ${c.w(c.loan.latePenaltyPerWeek)} रुपया जुर्माना लागेला, हफ्ता गिन के जोड़ीं।`,
    whyNot: (c) => `केहू कहे कि एक हफ्ता छूटल, ${c.w(c.loan.latePenaltyPerWeek * WRONG_DEMAND_MULTIPLE)} रुपया जुर्माना दीं। रउआ देब? काहे, कि काहे ना?`,
    whyNotCase: (c) => `अब केहू कहे कि दू हफ्ता छूटल, ${c.w(c.loan.latePenaltyPerWeek * SECOND_DEMAND_MULTIPLE)} रुपया दीं। रउआ देब? काहे?`,
    whyNotPay: (c) => `जनि दीं। एक हफ्ता के जुर्माना खाली ${c.w(c.loan.latePenaltyPerWeek)} रुपया ह, एकरा से जादा केहू ना माँग सके। जइसे दोकानदार लिखल दाम से जादा ना ले सके।`,
    whyNotAgain: (c) => `लोन के कागज में जुर्माना हफ्ता के ${c.w(c.loan.latePenaltyPerWeek)} रुपया लिखल बा। केहू जादा माँगे त मना करीं आ ब्रांच के बताईं।`,
    insuranceWhyChosen: () => "रउआ बीमा काहे चुननी? अपना शब्द में बताईं।",
    insuranceWhyNot: () => "रउआ बीमा काहे ना चुननी? अपना शब्द में बताईं।",
    noted: () => "कौनो बात ना, ब्रांच के केहू रउआ से ई बात फेर समझी। आगे चलल जाव।",
  },
  mai: {
    why: (c) => `लोन ${c.w(c.loan.principal)} टाकाक अछि, तखन हाथमे कम किएक आओत?`,
    whyCase: (c) => `आब सोचू, ककरो बहिनक लोन ${c.w(OTHER_LOAN)} टाकाक अछि। की ओकर हाथमे पूरा ${c.w(OTHER_LOAN)} आओत? किएक?`,
    whyFull: (c) => `पूरा ${c.w(c.loan.principal)} हाथमे नहि अबैत अछि। लोन दैत काल ${c.cuts} कटि जाइत अछि। जेना मंडीमे अनाज तौलैत काल बोराक वजन घटा दैत छैक।`,
    whyAgain: () => "लोन देबासँ पहिने ओहिमेसँ फीस आ बीमाक पाइ निकालि लेल जाइत अछि, बाँकी अहाँक हाथ अबैत अछि।",
    cost: (c) => `ई लोन अहाँकेँ भेटय बला पाइसँ ${c.w(loanCost(c.loan))} टाका बेसी पड़त। यैह एहि लोनक दाम अछि। अपन शब्दमे कहू, एहि लोनक दाम कतेक टाका अछि?`,
    costAgain: (c) => `अहाँक हाथ ${c.w(c.loan.cashInHand)} आओत आ अहाँ कुल ${c.w(c.loan.totalRepayment)} घुराएब। दुनूक फरक ${c.w(loanCost(c.loan))} टाका अछि। लोनक दाम कतेक अछि?`,
    costAfter: (c) => `बीमा हटलाक बाद एहि लोनक दाम ${c.w(loanCost(c.loan))} टाका अछि।`,
    whatIf: (c, n) => `मानि लिअ ${c.w(n)} हफ्ता किस्त छूटि गेल। कुल कतेक जुर्माना लागत?`,
    whatIfPerWeek: (c) => `${c.w(c.loan.latePenaltyPerWeek)} टाका एक हफ्ताक जुर्माना अछि। जतेक हफ्ता छूटत, ततेक बेर ${c.w(c.loan.latePenaltyPerWeek)} जुड़त, जेना दू दिनक मजदूरी दू बेर गनल जाइत अछि।`,
    whatIfAgain: (c) => `सब छूटल हफ्ता पर ${c.w(c.loan.latePenaltyPerWeek)} टाका जुर्माना लगैत अछि, हफ्ता गनि कऽ जोड़ू।`,
    whyNot: (c) => `कियो कहय जे एक हफ्ता छूटल, ${c.w(c.loan.latePenaltyPerWeek * WRONG_DEMAND_MULTIPLE)} टाका जुर्माना दिअ। अहाँ देबैक? किएक, वा किएक नहि?`,
    whyNotCase: (c) => `आब कियो कहय जे दू हफ्ता छूटल, ${c.w(c.loan.latePenaltyPerWeek * SECOND_DEMAND_MULTIPLE)} टाका दिअ। अहाँ देबैक? किएक?`,
    whyNotPay: (c) => `नहि दिअ। एक हफ्ताक जुर्माना खाली ${c.w(c.loan.latePenaltyPerWeek)} टाका अछि, एहिसँ बेसी कियो नहि माँगि सकैत अछि। जेना दोकानदार लिखल दामसँ बेसी नहि लऽ सकैत अछि।`,
    whyNotAgain: (c) => `लोनक कागजमे जुर्माना हफ्ताक ${c.w(c.loan.latePenaltyPerWeek)} टाका लिखल अछि। कियो बेसी माँगय तऽ मना करू आ ब्रांचकेँ कहू।`,
    insuranceWhyChosen: () => "अहाँ बीमा किएक चुनलहुँ? अपन शब्दमे कहू।",
    insuranceWhyNot: () => "अहाँ बीमा किएक नहि चुनलहुँ? अपन शब्दमे कहू।",
    noted: () => "कोनो बात नहि, ब्रांचक कोनो व्यक्ति अहाँसँ ई बात फेर बुझताह। आगाँ चलू।",
  },
};

const ENGLISH: Record<keyof UnderstandingLines, (loan: Loan, n: number) => string> = {
  why: (l) => `The loan is ₹${l.principal}. Why will less come to your hand?`,
  whyCase: () => `Think of another woman whose loan is ₹${OTHER_LOAN}. Will the whole ₹${OTHER_LOAN} come to her hand? Why?`,
  whyFull: (l) => `The whole ₹${l.principal} does not come to your hand: the fee and insurance are cut first, like the sack's weight taken off the grain.`,
  whyAgain: () => "The fee and insurance are taken out before the loan is paid; the rest comes to you.",
  cost: (l) => `This loan costs ₹${loanCost(l)} more than you receive. That is its cost. In your own words, what does it cost?`,
  costAgain: (l) => `You receive ₹${l.cashInHand} and repay ₹${l.totalRepayment}. The difference, ₹${loanCost(l)}, is the cost. What is the cost?`,
  costAfter: (l) => `With the insurance removed, this loan costs ₹${loanCost(l)}.`,
  whatIf: (l, n) => `Suppose ${n} weeks of instalments are missed. How much penalty in all? (Answer: ₹${whatIfTarget(l, n)})`,
  whatIfPerWeek: (l) => `₹${l.latePenaltyPerWeek} is one week's penalty; it is added once for each missed week.`,
  whatIfAgain: (l) => `Each missed week adds ₹${l.latePenaltyPerWeek}; count the weeks and add.`,
  whyNot: (l) => `Someone says one week was missed, pay ₹${l.latePenaltyPerWeek * WRONG_DEMAND_MULTIPLE}. Will you pay? Why or why not?`,
  whyNotCase: (l) => `Someone says two weeks were missed, pay ₹${l.latePenaltyPerWeek * SECOND_DEMAND_MULTIPLE}. Will you pay? Why?`,
  whyNotPay: (l) => `Do not pay. One week's penalty is only ₹${l.latePenaltyPerWeek}; nobody may ask more, as a shop may not charge above the marked price.`,
  whyNotAgain: (l) => `The loan papers say ₹${l.latePenaltyPerWeek} a week. Refuse more and tell the branch.`,
  insuranceWhyChosen: () => "Why did you choose the insurance? In your own words.",
  insuranceWhyNot: () => "Why did you not choose the insurance? In your own words.",
  noted: () => "That is fine; a person from the branch will go over this with you. Let us go on.",
};

export type UnderstandingLine = keyof UnderstandingLines;

export function understandingText(lang: Lang, loan: Loan, line: UnderstandingLine, n = FIRST_WHATIF_WEEKS): string {
  const w = (x: number) => numberToWords(x, lang);
  const premium = loan.insurancePremium > 0 ? w(loan.insurancePremium) : null;
  const ctx: Ctx = { w, loan, cuts: CUTS[lang](w(loan.fee), premium) };
  const text = LINES[lang][line];
  return line === "whatIf" ? (text as CaseText)(ctx, n) : (text as Text)(ctx);
}

export function understandingEnglish(loan: Loan, line: UnderstandingLine, n = FIRST_WHATIF_WEEKS): string {
  return ENGLISH[line](loan, n);
}

/** Every line, for rendering clips and for the clip index. */
export const UNDERSTANDING_LINES: readonly UnderstandingLine[] = Object.keys(ENGLISH) as UnderstandingLine[];
