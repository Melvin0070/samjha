import { parseNumbers } from "./numbers";
import { lineCtx } from "./script-text";
import type { Lang, Loan } from "./types";

/** Approved lines of the take-home number, the call she places after signing (R-CALL-10..12). */
export type TakeHomeLine =
  | "intro"
  | "id_question"
  | "id_failed"
  | "readback"
  | "offer"
  | "prompt_more"
  | "not_heard"
  | "goodbye"
  | "person";

/** Sample questions the offer names, each answered by askRecord from her own record. */
export const PROACTIVE_TOPICS: readonly string[] = [
  "what if I miss a week",
  "what does insurance cover",
  "can I return the loan",
];

type Ctx = ReturnType<typeof lineCtx> & { every: string; insured: boolean };
type Lines = Record<TakeHomeLine, (c: Ctx) => string>;

const TEXT: Record<Lang, Lines> = {
  hi: {
    intro: () => "मैं समझा हूँ, एक एआई सहायक, कोई इंसान नहीं। किसी भी समय इंसान से बात के लिए शून्य दबाइए या 'इंसान' बोलिए।",
    id_question: (c) => `पहचान के लिए एक सवाल। आप हर ${c.every} कितने रुपये की किस्त भरती हैं? बस रकम बोलिए।`,
    id_failed: () => "माफ़ कीजिए, हम अभी आपके लोन की जानकारी नहीं बता सकते। एक इंसान आपको वापस फोन करेगा।",
    readback: (c) =>
      `आपके हाथ में ${c.w(c.loan.cashInHand)} रुपये आए। किस्त ${c.w(c.loan.instalment)} रुपये, हर ${c.day}। कुल ${c.w(c.loan.weeks)} किस्तें। कुल वापसी ${c.w(c.loan.totalRepayment)} रुपये। ${c.insured ? "आपने बीमा लिया है।" : "आपने बीमा नहीं लिया।"}`,
    offer: () =>
      "आप अपने लोन के बारे में कुछ भी पूछ सकती हैं, जैसे: एक हफ्ता चूक गई तो क्या होगा, बीमा में क्या मिलता है, क्या मैं लोन वापस कर सकती हूँ। आप क्या जानना चाहती हैं?",
    prompt_more: () => "और कुछ पूछना है?",
    not_heard: () => "मैं ठीक से सुन नहीं पाई। फिर से बोलिए।",
    goodbye: () => "धन्यवाद। जब चाहें इसी नंबर पर फिर फोन कीजिए। नमस्ते।",
    person: () => "ठीक है। एक इंसान आपको वापस फोन करेगा। धन्यवाद।",
  },
  bho: {
    intro: () => "हम समझा हईं, एगो एआई सहायक, कवनो आदमी ना। कबो आदमी से बात खातिर शून्य दबाईं भा 'आदमी' बोलीं।",
    id_question: (c) => `पहचान खातिर एगो सवाल। रउआ हर ${c.every} केतना रुपया के किस्त भरीले? बस रकम बोलीं।`,
    id_failed: () => "क्षमा करीं, हम अबहीं रउआ लोन के जानकारी ना बता सकीं। एगो आदमी रउआ के फेर फोन करी।",
    readback: (c) =>
      `रउआ हाथ में ${c.w(c.loan.cashInHand)} रुपया आइल। किस्त ${c.w(c.loan.instalment)} रुपया, हर ${c.day}। कुल ${c.w(c.loan.weeks)} किस्त। कुल वापसी ${c.w(c.loan.totalRepayment)} रुपया। ${c.insured ? "रउआ बीमा लेले बानी।" : "रउआ बीमा ना लेले बानी।"}`,
    offer: () =>
      "रउआ अपना लोन के बारे में कुछुओ पूछ सकत बानी, जइसे: एक हफ्ता छूट गइल त का होई, बीमा में का मिलेला, का हम लोन लौटा सकत बानी। रउआ का जाने के चाहत बानी?",
    prompt_more: () => "अउरी कुछ पूछे के बा?",
    not_heard: () => "हम ठीक से ना सुन पइनी। फेर से बोलीं।",
    goodbye: () => "धन्यवाद। जब मन करे एही नंबर पर फेर फोन करीं। प्रणाम।",
    person: () => "ठीक बा। एगो आदमी रउआ के फेर फोन करी। धन्यवाद।",
  },
  mai: {
    intro: () => "हम समझा छी, एकटा एआई सहायक, कोनो मनुक्ख नहि। कखनो मनुक्खसँ गप लेल शून्य दबाउ वा 'मनुक्ख' बाजू।",
    id_question: (c) => `पहचान लेल एकटा प्रश्न। अहाँ हर ${c.every} कतेक टाकाक किस्त भरैत छी? बस रकम बाजू।`,
    id_failed: () => "क्षमा करू, हम एखन अहाँक लोनक जानकारी नहि कहि सकैत छी। एकटा मनुक्ख अहाँकेँ फेर फोन करताह।",
    readback: (c) =>
      `अहाँक हाथमे ${c.w(c.loan.cashInHand)} टाका आएल। किस्त ${c.w(c.loan.instalment)} टाका, हर ${c.day}। कुल ${c.w(c.loan.weeks)} किस्त। कुल वापसी ${c.w(c.loan.totalRepayment)} टाका। ${c.insured ? "अहाँ बीमा लेने छी।" : "अहाँ बीमा नहि लेने छी।"}`,
    offer: () =>
      "अहाँ अपन लोनक बारेमे किछुओ पूछि सकैत छी, जेना: एक हफ्ता छूटि गेल तँ की होएत, बीमामे की भेटैत अछि, की हम लोन घुरा सकैत छी। अहाँ की जानए चाहैत छी?",
    prompt_more: () => "आओर किछु पूछबाक अछि?",
    not_heard: () => "हम ठीकसँ नहि सुनि सकलहुँ। फेरसँ बाजू।",
    goodbye: () => "धन्यवाद। जखन मोन हो एही नंबर पर फेर फोन करू। प्रणाम।",
    person: () => "ठीक अछि। एकटा मनुक्ख अहाँकेँ फेर फोन करताह। धन्यवाद।",
  },
};

const EVERY: Record<Lang, Record<"week" | "month", string>> = {
  hi: { week: "हफ्ते", month: "महीने" },
  bho: { week: "हफ्ता", month: "महीना" },
  mai: { week: "हफ्ता", month: "मास" },
};

export function takeHomeText(line: TakeHomeLine, loan: Loan, lang: Lang): string {
  const ctx: Ctx = { ...lineCtx(lang, loan), every: EVERY[lang][loan.cadence ?? "week"], insured: loan.insurancePremium > 0 };
  return TEXT[lang][line](ctx);
}

/** R-CALL-11: her instalment, said the same way by every reading, is the one question from her record. */
export function checkIdentity(readings: readonly string[], loan: Loan): "match" | "mismatch" | "unclear" {
  const heard = readings.map((r) => parseNumbers(r));
  if (heard.length > 0 && heard.every((n) => n.includes(loan.instalment))) return "match";
  if (heard.length > 0 && heard.every((n) => n.length > 0 && !n.includes(loan.instalment))) return "mismatch";
  return "unclear";
}

const PERSON = /(?:इंसान|इन्सान|आदमी|व्यक्ति|मनुक्ख|मनुष्य|एजेंट|ब्रांच से|शाखा से|\b(?:insaan|insan|aadmi|admi|vyakti|person|human|agent|branch se)\b)/iu;
const DONE = /^(?:(?:बस|ठीक है बस|ठीक बा बस|धन्यवाद|शुक्रिया|नहीं और कुछ नहीं|ना अउरी कुछ ना|नहि आओर किछु नहि|bas|theek hai bas|thik hai bas|dhanyavaad|dhanyavad|shukriya|nahi aur kuch nahi|no thanks|that's all)[\s,.!।]*)+(?:जी|ji)?[\s.!।]*$/iu;
const PUNCT = /[,.!?।]+/gu;
const SPACES = /\s+/gu;

/** R-CALL-10: she asks for a human at any turn. */
export function wantsPerson(reading: string): boolean {
  return PERSON.test(reading.normalize("NFC"));
}

/** R-CALL-12: she has nothing more to ask. */
export function isDone(reading: string): boolean {
  const text = reading.normalize("NFC").replace(PUNCT, " ").replace(SPACES, " ").trim();
  return text.length > 0 && DONE.test(text);
}
