import type { FactId, Lang, Loan, Verdict, Weekday } from "@/core/types";

const inr = new Intl.NumberFormat("en-IN");

export function rupees(value: number): string {
  return `₹${inr.format(value)}`;
}

export const LANG_OPTIONS: readonly { lang: Lang; native: string; english: string }[] = [
  { lang: "hi", native: "हिन्दी", english: "Hindi" },
  { lang: "bho", native: "भोजपुरी", english: "Bhojpuri" },
  { lang: "mai", native: "मैथिली", english: "Maithili" },
];

export function langLabel(lang: Lang): string {
  return LANG_OPTIONS.find((o) => o.lang === lang)?.english ?? lang;
}

const WEEKDAY_HI: Record<Weekday, string> = {
  mon: "सोमवार",
  tue: "मंगलवार",
  wed: "बुधवार",
  thu: "गुरुवार",
  fri: "शुक्रवार",
  sat: "शनिवार",
  sun: "रविवार",
};

export const WEEKDAY_EN: Record<Weekday, string> = {
  mon: "Monday",
  tue: "Tuesday",
  wed: "Wednesday",
  thu: "Thursday",
  fri: "Friday",
  sat: "Saturday",
  sun: "Sunday",
};

export const WEEKDAY_INDEX: Record<Weekday, number> = {
  mon: 0,
  tue: 1,
  wed: 2,
  thu: 3,
  fri: 4,
  sat: 5,
  sun: 6,
};

export interface FactFace {
  english: string;
  /** Large numeral shown on the picture card. */
  figure: string;
  /** Small Devanagari note beside the figure; decorative, never required reading. */
  note: string;
  /** English line for the officer. */
  officer: string;
}

export function factFace(factId: FactId, loan: Loan): FactFace {
  switch (factId) {
    case "cash_in_hand":
      return {
        english: "Cash in hand",
        figure: rupees(loan.cashInHand),
        note: "हाथ में",
        officer: `${rupees(loan.principal)} − ${rupees(loan.fee)} fee − ${rupees(loan.insurancePremium)} insurance`,
      };
    case "instalment":
      return {
        english: "Weekly instalment",
        figure: rupees(loan.instalment),
        note: `हर ${WEEKDAY_HI[loan.instalmentDay]}`,
        officer: `every ${WEEKDAY_EN[loan.instalmentDay]}`,
      };
    case "weeks":
      return {
        english: "Number of weeks",
        figure: String(loan.weeks),
        note: "हफ़्ते",
        officer: `${loan.weeks} weekly payments`,
      };
    case "total":
      return {
        english: "Total repayment",
        figure: rupees(loan.totalRepayment),
        note: "कुल",
        officer: `${rupees(loan.instalment)} × ${loan.weeks}`,
      };
    case "insurance":
      return {
        english: "What insurance covers",
        figure: "माफ़",
        note: "लोन",
        officer: "loan is cleared if she dies",
      };
    case "penalty":
      return {
        english: "Late penalty",
        figure: rupees(loan.latePenaltyPerWeek),
        note: "देर पर",
        officer: "per missed week",
      };
    default: {
      const unreachable: never = factId;
      throw new Error(`Unknown fact ${String(unreachable)}`);
    }
  }
}

export type Tone = "pass" | "retry" | "neutral" | "void";

export function verdictTone(verdict: Verdict | null): Tone {
  switch (verdict) {
    case "pass":
      return "pass";
    case "fail":
    case "partial":
    case "noise":
      return "retry";
    case "void":
      return "void";
    default:
      return "neutral";
  }
}

export const VERDICT_EN: Record<Verdict, string> = {
  pass: "Pass",
  fail: "Try again",
  partial: "Half right",
  readback: "Read back",
  void: "Voided",
  noise: "Too quiet",
  question: "Question",
};
