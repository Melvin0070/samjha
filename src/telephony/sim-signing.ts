import { isMonthly } from "@/core/check-facts";
import { SEED_LOAN } from "@/core/loan";
import { numberToWords } from "@/core/numbers";
import { sampleId } from "@/core/samples";
import type { FactId, Lang, Loan } from "@/core/types";
import { FIRST_WHATIF_WEEKS, loanCost, whatIfTarget } from "@/core/understanding";
import type { CallerMove } from "./sim";

const answers: Record<Lang, { why: string; cost: string; whyNot: string; reason: string }> = {
  hi: { why: "फीस और बीमा पहले कट जाते हैं", cost: "छह हज़ार छह सौ चालीस", whyNot: "नहीं दूँगी, जुर्माना तो पचास ही है", reason: "घर में बच्चे छोटे हैं" },
  bho: { why: "फीस आ बीमा पहिले कट जाला", cost: "छव हज़ार छव सौ चालीस", whyNot: "ना देब, जुर्माना खाली पचास बा", reason: "घर में लइका छोट बा" },
  mai: { why: "फीस आ बीमा पहिने कटि जाइत अछि", cost: "छह हज़ार छह सय चालीस", whyNot: "नहि देब, जुर्माना खाली पचास अछि", reason: "घरमे बच्चा छोट अछि" },
};

/**
 * Her right answers, by fact, for a loan with no recorded sample answers: its own figures in
 * words. Both recognisers write Bhojpuri and Maithili as Hindi, so the Hindi sentence stands for all three.
 */
const CLAUSE_ANSWERS: Partial<Record<FactId, string>> = {
  can_lose: "किस्त नहीं भरी तो मेरे गहने नीलाम हो जाएँगे",
  can_change: "ब्याज बढ़ सकता है तो किस्त भी बढ़ेगी",
  others_owe: "मैं नहीं भरूँगी तो रमेश जी को भरना पड़ेगा",
};

const HINDI_DAYS = { mon: "सोमवार", tue: "मंगलवार", wed: "बुधवार", thu: "गुरुवार", fri: "शुक्रवार", sat: "शनिवार", sun: "रविवार" } as const;

export function loanAnswer(lang: Lang, loan: Loan, fact: FactId): string {
  const w = (n: number) => numberToWords(n, lang);
  const monthly = isMonthly(loan);
  const every = monthly ? "हर महीने" : "हर हफ्ते";
  const due = monthly && loan.instalmentDate !== undefined ? `${w(loan.instalmentDate)} तारीख को` : `${HINDI_DAYS[loan.instalmentDay]} को`;
  switch (fact) {
    case "cash_in_hand":
      return `हाथ में ${w(loan.cashInHand)} रुपये मिलेंगे`;
    case "instalment":
      return `${every} ${w(loan.instalment)} रुपये, ${due}`;
    case "weeks":
      return `${w(loan.weeks)} ${monthly ? "महीने" : "हफ्ते"} तक भरना है`;
    case "total":
      return `कुल ${w(loan.totalRepayment)} लौटाने हैं`;
    case "insurance":
      return "मैं न रहूँ तो लोन माफ़ हो जाएगा";
    case "penalty":
      return `किस्त छूटी तो ${every} ${w(loan.latePenaltyPerWeek)} रुपये जुर्माना`;
    default:
      return CLAUSE_ANSWERS[fact] ?? "";
  }
}

/** The six terms and the understanding questions between them, answered right, for this loan. */
export function signingTermAnswers(lang: Lang, loan: Loan = SEED_LOAN): CallerMove[] {
  const seed = loan.id === SEED_LOAN.id;
  const right = (fact: FactId): CallerMove =>
    seed ? { do: "answer", sample: sampleId(fact, lang, "correct") } : { do: "answer", text: loanAnswer(lang, loan, fact) };
  const { why } = answers[lang];
  const w = (n: number) => numberToWords(n, lang);
  const cost = seed ? answers[lang].cost : w(loanCost(loan));
  const whyNot = seed ? answers[lang].whyNot : `नहीं दूँगी, जुर्माना तो ${w(loan.latePenaltyPerWeek)} ही है`;
  const whatIf: CallerMove = seed
    ? { do: "answer", sample: `whatif.${lang}.correct` }
    : { do: "answer", text: `${w(whatIfTarget(loan, FIRST_WHATIF_WEEKS))} रुपये` };
  return [
    right("cash_in_hand"), { do: "answer", text: why },
    right("instalment"), right("weeks"), right("total"), { do: "answer", text: cost },
    right("insurance"), whatIf, { do: "answer", text: whyNot },
    ...(loan.clauses ?? []).map((clause): CallerMove => ({ do: "answer", text: loanAnswer(lang, loan, clause.factId) })),
  ];
}

export function signingReasonAnswer(lang: Lang) {
  return { do: "answer", text: answers[lang].reason } as const;
}
