import { numberToWords, parseNumbers } from "./numbers";
import type { Lang, Loan } from "./types";
import { readYesNo, type YesNo } from "./yes-no";

/**
 * R-NEED-7: her need (P-NEED-1, P-NEED-2, P-NEED-4, P-NEED-6) and the private
 * check (P-NEED-3, P-CALL-5) as pure code, shared by the app and the phone.
 * The four application answers are kept in her words and never graded. Only
 * the figures she says back in the private check are graded, by the parser.
 * No line here says whether she can afford the loan (P-NEED-5).
 */

export type NeedQuestion = "purpose" | "amount" | "user" | "repayer";
export const NEED_QUESTIONS: readonly NeedQuestion[] = ["purpose", "amount", "user", "repayer"];

/** Her four answers, in her own words. `amount` is the parser's reading of her figure. */
export interface StatedNeed {
  purpose: string;
  amount: number | null;
  user: string;
  repayer: string;
}

/** What the record says about her answers. None of these blocks the loan. */
export type NeedTag = "repays_loan" | "other_user" | "other_repayer";

/** Figures the lender supplies for the private check; never from her or a model. */
export interface HouseholdFigures {
  /** What her household pays per week across all active loans, this one included. */
  perWeek: number;
  /** How many lenders her household owes, this one included. */
  lenders: number;
}

/** Illustrative figures for the seed loan: her ₹870 a week and ₹650 to one other lender. Not a real household. */
export const SEED_HOUSEHOLD: HouseholdFigures = { perWeek: 1520, lenders: 2 };

/** Illustrative stated need for the seed loan: she asked for less than was sanctioned. */
export const SEED_NEED: StatedNeed = {
  purpose: "सिलाई मशीन के लिए",
  amount: 30000,
  user: "मैं खुद",
  repayer: "मैं",
};

export type PrivateStep = "still_wants" | "household_total" | "lenders";
export const PRIVATE_STEPS: readonly PrivateStep[] = ["still_wants", "household_total", "lenders"];

const SEPARATORS = /[^\p{L}\p{M}\p{N}\s]+/gu;
const SPACES = /\s+/gu;
const REPAYS_LOAN = /(?:पुराना|पुरान|पहिले|पहले|पिछला|दूसर|दोसर|दूसरा|और|आउर|बाकी)\s*(?:\S+\s*){0,2}(?:लोन|कर्ज|कर्जा|करजा|उधार|क़र्ज़)|(?:लोन|कर्ज|कर्जा|करजा|उधार|क़र्ज़)\s*(?:\S+\s*){0,2}(?:चुका|चुकाव|चुकाब|भर|पटा|लौटा|उतार|सधा)|(?:repay|pay\s*off|clear)\s*(?:\S+\s*){0,2}(?:loan|debt)|(?:old|other|another)\s*loan/iu;
const SELF = /(?:^|\s)(?:मैं|मै|हम|हमहीं|हमही|हमनी|हमें|खुद|ख़ुद|अपने|अपना|आपन|स्वयं|i|me|myself|self|main|hum|khud)(?:\s|$)/iu;
const OTHERS = /पति|आदमी|मरद|मर्द|घरवाला|बेटा|बेटवा|बेटी|ससुर|सास|देवर|भाई|भैया|जेठ|बहू|पड़ोसी|परोसी|husband|son|daughter|brother|father|neighbour|neighbor|someone|pati|beta|sasur|bhai/iu;
const LOWER_WORDS = /कम|छोटा|छोट|थोड़ा|थोड़|जितना\s*(?:माँगा|मांगा|बोला|कहा)|less|smaller|lower|kam|chhota/iu;
const ALL_WORDS = /पूरा|पूरे|पूरी|पुरा|सब|सबे|full|whole|all|poora|pura/iu;

/** P-NEED-5: words that judge whether she can afford it. No line of Samjha's may hold them. */
export const AFFORD_WORDS = /afford|सामर्थ्य|हैसियत|औकात|क्षमता|(?:चुका|भर|लौटा)\s*(?:पाएँगी|पाएंगी|पाओगी|पइबू|सकब|सकैत|सकेंगी|सकती)|(?:can|could)\s*(?:you|she)\s*(?:pay|repay|manage)|(?:too|very)\s*(?:much|high|big)|ज़्यादा\s*है|ज्यादा\s*है|बहुत\s*(?:बड़ा|ज्यादा|ज़्यादा)|मत\s*लीजिए|ले\s*लीजिए|(?:should|must)\s*(?:not\s*)?(?:take|refuse)/iu;

function clean(text: string): string {
  return text.normalize("NFC").replace(SEPARATORS, " ").replace(SPACES, " ").trim().toLowerCase();
}

/** P-NEED-1: her words are kept as said, trimmed only. Nothing is graded. */
export function keepWords(raw: string): string {
  return raw.normalize("NFC").replace(SPACES, " ").trim();
}

/**
 * P-NEED-1: the amount she needs, read by the parser. Every recogniser must
 * hear the same single figure, else she is asked again (null), as for any figure.
 */
export function readNeedAmount(readings: readonly string[]): number | null {
  let agreed: number | null = null;
  for (const raw of readings) {
    const figures = [...new Set(parseNumbers(clean(raw)))];
    if (figures.length !== 1) return null;
    if (agreed !== null && agreed !== figures[0]) return null;
    agreed = figures[0];
  }
  return agreed;
}

function namesOthers(raw: string): boolean {
  const text = ` ${clean(raw)} `;
  return OTHERS.test(text) && !SELF.test(text);
}

/** P-NEED-4, P-NEED-6: what the record notes from her words. Never a block. */
export function needTags(need: StatedNeed): NeedTag[] {
  const tags: NeedTag[] = [];
  if (REPAYS_LOAN.test(clean(need.purpose))) tags.push("repays_loan");
  if (namesOthers(need.user)) tags.push("other_user");
  if (namesOthers(need.repayer)) tags.push("other_repayer");
  return tags;
}

/** P-NEED-2: the amount question is asked only when the sanctioned amount is more than she said she needs. */
export function asksAmount(loan: Loan, need: StatedNeed | null | undefined): boolean {
  return need?.amount !== null && need?.amount !== undefined && need.amount > 0 && loan.principal > need.amount;
}

export type AmountChoice = "sanctioned" | "lower" | "unclear";

/** P-NEED-2: which amount she wants. Her stated figure, or words for less, are the lower one. */
export function readAmountChoice(raw: string, loan: Loan, need: StatedNeed): AmountChoice {
  const text = clean(raw);
  if (text === "" || need.amount === null) return "unclear";
  const figures = new Set(parseNumbers(text));
  const lower = figures.has(need.amount);
  const sanctioned = figures.has(loan.principal);
  if (lower && !sanctioned) return "lower";
  if (sanctioned && !lower) return "sanctioned";
  if (figures.size > 0) return "unclear";
  const saysLower = LOWER_WORDS.test(text);
  const saysAll = ALL_WORDS.test(text);
  if (saysLower && !saysAll) return "lower";
  if (saysAll && !saysLower) return "sanctioned";
  return "unclear";
}

export type SayBack = "right" | "wrong" | "no_figure";

/** P-NEED-3, P-NEED-6: she says back a lender figure. Right only when the one figure she says is that figure. */
export function readSayBack(raw: string, target: number): SayBack {
  const figures = [...new Set(parseNumbers(clean(raw)))];
  if (figures.length === 0) return "no_figure";
  return figures.length === 1 && figures[0] === target ? "right" : "wrong";
}

/** The target for each graded private step. */
export function privateTarget(step: Exclude<PrivateStep, "still_wants">, figures: HouseholdFigures): number {
  return step === "household_total" ? figures.perWeek : figures.lenders;
}

/** P-CALL-5: whether she still wants the loan. Anything but a plain yes goes to a person. */
export function readStillWants(raw: string): YesNo {
  return readYesNo(raw);
}

interface Ctx {
  w: (n: number) => string;
  loan: Loan;
  need: StatedNeed | null;
  figures: HouseholdFigures | null;
}

type Text = (c: Ctx) => string;

interface NeedLines {
  purpose: Text;
  amount: Text;
  user: Text;
  repayer: Text;
  amountAgain: Text;
  kept: Text;
  amountChoice: Text;
  amountChoiceAgain: Text;
  amountLower: Text;
  amountSanctioned: Text;
  youOwe: Text;
  stillWants: Text;
  householdTotal: Text;
  householdAgain: Text;
  lenders: Text;
  lendersAgain: Text;
  privateDone: Text;
  privatePerson: Text;
}

const needAmount = (c: Ctx) => c.w(c.need?.amount ?? 0);
const perWeek = (c: Ctx) => c.w(c.figures?.perWeek ?? 0);
const lenderCount = (c: Ctx) => c.w(c.figures?.lenders ?? 0);

// Drafts: Hindi, Bhojpuri and Maithili wording awaits review by a native speaker (T2).
const LINES: Record<Lang, NeedLines> = {
  hi: {
    purpose: () => "यह लोन आप किस काम के लिए ले रही हैं? अपने शब्दों में बताइए।",
    amount: () => "आपको कितने रुपये चाहिए?",
    user: () => "यह पैसा कौन इस्तेमाल करेगा?",
    repayer: () => "किस्त कौन भरेगा?",
    amountAgain: () => "रकम साफ़ सुनाई नहीं दी। आपको कितने रुपये चाहिए, एक बार फिर बताइए।",
    kept: () => "आपकी बात लिख ली गई है। इसमें कोई जवाब सही या ग़लत नहीं है।",
    amountChoice: (c) => `आपने कहा था कि आपको ${needAmount(c)} रुपये चाहिए। मंज़ूर लोन ${c.w(c.loan.principal)} रुपये का है। आप कौन सी रकम लेना चाहती हैं?`,
    amountChoiceAgain: (c) => `${needAmount(c)} रुपये, या ${c.w(c.loan.principal)} रुपये? जो रकम आप चाहती हैं, वह बोलिए।`,
    amountLower: (c) => `आपने ${needAmount(c)} रुपये चुने। यह लोन अभी रुका है। ब्रांच नई शर्तें बनाएगी, फिर बदली हुई बातें आपसे फिर पूछी जाएँगी।`,
    amountSanctioned: (c) => `आपने ${c.w(c.loan.principal)} रुपये चुने। आगे चलते हैं।`,
    youOwe: () => "पैसा कोई भी इस्तेमाल करे या भरे, यह लोन आपके नाम पर है। इसे चुकाने की ज़िम्मेदारी आपकी है।",
    stillWants: () => "क्या आप अब भी यह लोन चाहती हैं? हाँ या नहीं बोलिए।",
    householdTotal: (c) => `लेंडर के हिसाब से आपके घर के सारे लोन मिलाकर, यह लोन भी, हर हफ्ते ${perWeek(c)} रुपये की किस्त बनती है। अपने शब्दों में बताइए, आपका घर हर हफ्ते कुल कितना भरेगा?`,
    householdAgain: (c) => `सारे लोन मिलाकर हर हफ्ते ${perWeek(c)} रुपये। हर हफ्ते कुल कितना?`,
    lenders: (c) => `आपका घर ${lenderCount(c)} जगह से लोन ले चुका है, यह लोन भी गिनकर। कितनी जगह का लोन है?`,
    lendersAgain: (c) => `यह लोन गिनकर ${lenderCount(c)} जगह। कितनी जगह?`,
    privateDone: () => "धन्यवाद। आपकी बातें रिकॉर्ड में हैं।",
    privatePerson: () => "कोई बात नहीं। ब्रांच का कोई व्यक्ति, जो लोन नहीं बेचता, आपसे बात करेगा।",
  },
  bho: {
    purpose: () => "ई लोन रउआ कवना काम खातिर लेत बानी? अपना शब्द में बताईं।",
    amount: () => "रउआ के केतना रुपया चाहीं?",
    user: () => "ई पइसा के खरच करी?",
    repayer: () => "किस्त के भरी?",
    amountAgain: () => "रकम साफ ना सुनाइल। रउआ के केतना रुपया चाहीं, एक बेर फेर बताईं।",
    kept: () => "रउआ बात लिखा गइल। एमें कवनो जवाब सही चाहे गलत ना होला।",
    amountChoice: (c) => `रउआ कहनी कि रउआ के ${needAmount(c)} रुपया चाहीं। मंजूर लोन ${c.w(c.loan.principal)} रुपया के बा। रउआ कवन रकम लेवे के चाहत बानी?`,
    amountChoiceAgain: (c) => `${needAmount(c)} रुपया, कि ${c.w(c.loan.principal)} रुपया? जवन रकम चाहीं, ऊ बोलीं।`,
    amountLower: (c) => `रउआ ${needAmount(c)} रुपया चुननी। ई लोन अभी रुकल बा। ब्रांच नया शर्त बनाई, तब बदलल बात रउआ से फेर पूछल जाई।`,
    amountSanctioned: (c) => `रउआ ${c.w(c.loan.principal)} रुपया चुननी। आगे चलल जाव।`,
    youOwe: () => "पइसा केहू खरच करे चाहे भरे, ई लोन रउआ नाम पर बा। एकरा के चुकावे के जिम्मेदारी रउआ के बा।",
    stillWants: () => "का रउआ अबहियो ई लोन चाहत बानी? हँ चाहे ना बोलीं।",
    householdTotal: (c) => `लेंडर के हिसाब से रउआ घर के सब लोन मिला के, ई लोन भी, हर हफ्ता ${perWeek(c)} रुपया के किस्त बनेला। अपना शब्द में बताईं, रउआ घर हर हफ्ता कुल केतना भरी?`,
    householdAgain: (c) => `सब लोन मिला के हर हफ्ता ${perWeek(c)} रुपया। हर हफ्ता कुल केतना?`,
    lenders: (c) => `रउआ घर ${lenderCount(c)} जगह से लोन लेले बा, ई लोन भी गिन के। केतना जगह के लोन बा?`,
    lendersAgain: (c) => `ई लोन गिन के ${lenderCount(c)} जगह। केतना जगह?`,
    privateDone: () => "धन्यवाद। रउआ बात रिकॉर्ड में बा।",
    privatePerson: () => "कवनो बात ना। ब्रांच के केहू, जे लोन ना बेचे, रउआ से बात करी।",
  },
  mai: {
    purpose: () => "ई लोन अहाँ कोन काजक लेल लऽ रहल छी? अपन शब्दमे कहू।",
    amount: () => "अहाँकेँ कतेक टाका चाही?",
    user: () => "ई पाइ के खर्च करत?",
    repayer: () => "किस्त के भरत?",
    amountAgain: () => "रकम साफ नहि सुनाएल। अहाँकेँ कतेक टाका चाही, एक बेर फेर कहू।",
    kept: () => "अहाँक बात लिखि लेल गेल। एहिमे कोनो जवाब सही वा गलत नहि होइत अछि।",
    amountChoice: (c) => `अहाँ कहने रही जे अहाँकेँ ${needAmount(c)} टाका चाही। मंजूर लोन ${c.w(c.loan.principal)} टाकाक अछि। अहाँ कोन रकम लेबऽ चाहैत छी?`,
    amountChoiceAgain: (c) => `${needAmount(c)} टाका, वा ${c.w(c.loan.principal)} टाका? जे रकम चाही, से बाजू।`,
    amountLower: (c) => `अहाँ ${needAmount(c)} टाका चुनलहुँ। ई लोन एखन रुकल अछि। ब्रांच नव शर्त बनाओत, तखन बदलल बात अहाँसँ फेर पुछल जाएत।`,
    amountSanctioned: (c) => `अहाँ ${c.w(c.loan.principal)} टाका चुनलहुँ। आगाँ चलू।`,
    youOwe: () => "पाइ कियो खर्च करय वा भरय, ई लोन अहाँक नाम पर अछि। एकरा चुकएबाक जिम्मेदारी अहाँक अछि।",
    stillWants: () => "की अहाँ एखनो ई लोन चाहैत छी? हँ वा नहि बाजू।",
    householdTotal: (c) => `लेंडरक हिसाबसँ अहाँक घरक सब लोन मिला कऽ, ई लोन सेहो, सब हफ्ता ${perWeek(c)} टाकाक किस्त बनैत अछि। अपन शब्दमे कहू, अहाँक घर सब हफ्ता कुल कतेक भरत?`,
    householdAgain: (c) => `सब लोन मिला कऽ सब हफ्ता ${perWeek(c)} टाका। सब हफ्ता कुल कतेक?`,
    lenders: (c) => `अहाँक घर ${lenderCount(c)} ठामसँ लोन लेने अछि, ई लोन सेहो गनि कऽ। कतेक ठामक लोन अछि?`,
    lendersAgain: (c) => `ई लोन गनि कऽ ${lenderCount(c)} ठाम। कतेक ठाम?`,
    privateDone: () => "धन्यवाद। अहाँक बात रिकॉर्डमे अछि।",
    privatePerson: () => "कोनो बात नहि। ब्रांचक कोनो व्यक्ति, जे लोन नहि बेचैत छथि, अहाँसँ बात करताह।",
  },
};

const ENGLISH: Record<keyof NeedLines, (c: Ctx) => string> = {
  purpose: () => "What are you taking this loan for? In your own words.",
  amount: () => "How many rupees do you need?",
  user: () => "Who will use this money?",
  repayer: () => "Who will pay the instalments?",
  amountAgain: () => "The amount was not clear. How many rupees do you need?",
  kept: () => "Your words are recorded. No answer here is right or wrong.",
  amountChoice: (c) => `You said you need ₹${c.need?.amount ?? 0}. The sanctioned loan is ₹${c.loan.principal}. Which amount do you want?`,
  amountChoiceAgain: (c) => `₹${c.need?.amount ?? 0} or ₹${c.loan.principal}? Say the amount you want.`,
  amountLower: (c) => `You chose ₹${c.need?.amount ?? 0}. This loan is on hold. The branch will issue new terms, and the changed ones will be asked again.`,
  amountSanctioned: (c) => `You chose ₹${c.loan.principal}. Let us go on.`,
  youOwe: () => "Whoever uses or pays the money, this loan is in your name. You are the one who owes it.",
  stillWants: () => "Do you still want this loan? Say yes or no.",
  householdTotal: (c) => `By the lender's figures, all your household's loans together, this one included, come to ₹${c.figures?.perWeek ?? 0} a week. In your own words, how much will your household pay each week?`,
  householdAgain: (c) => `All loans together, ₹${c.figures?.perWeek ?? 0} a week. How much each week?`,
  lenders: (c) => `Your household owes ${c.figures?.lenders ?? 0} lenders, this one included. How many lenders?`,
  lendersAgain: (c) => `${c.figures?.lenders ?? 0} lenders, this one included. How many?`,
  privateDone: () => "Thank you. Your answers are in the record.",
  privatePerson: () => "That is fine. A person from the branch who does not sell loans will talk with you.",
};

export type NeedLine = keyof NeedLines;

/** Every line, for rendering clips and for the clip index. */
export const NEED_LINES: readonly NeedLine[] = Object.keys(ENGLISH) as NeedLine[];

/** Lines that hold the household figures: never on a loudspeaker (P-PRIV-2). */
export const PRIVATE_LINES: readonly NeedLine[] = ["householdTotal", "householdAgain", "lenders", "lendersAgain"];

export function needText(lang: Lang, loan: Loan, line: NeedLine, need: StatedNeed | null = null, figures: HouseholdFigures | null = null): string {
  return LINES[lang][line]({ w: (x) => numberToWords(x, lang), loan, need, figures });
}

export function needEnglish(loan: Loan, line: NeedLine, need: StatedNeed | null = null, figures: HouseholdFigures | null = null): string {
  return ENGLISH[line]({ w: String, loan, need, figures });
}
