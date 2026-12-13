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
        english: loan.cadence === "month" ? "Monthly instalment" : "Weekly instalment",
        figure: rupees(loan.instalment),
        note: loan.cadence === "month" ? `हर महीने ${loan.instalmentDate ?? ""} तारीख` : `हर ${WEEKDAY_HI[loan.instalmentDay]}`,
        officer: loan.cadence === "month" ? `date ${loan.instalmentDate ?? "?"} of each month` : `every ${WEEKDAY_EN[loan.instalmentDay]}`,
      };
    case "weeks":
      return {
        english: loan.cadence === "month" ? "Number of months" : "Number of weeks",
        figure: String(loan.weeks),
        note: loan.cadence === "month" ? "महीने" : "हफ़्ते",
        officer: `${loan.weeks} ${loan.cadence === "month" ? "monthly" : "weekly"} payments`,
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
    case "can_lose":
      return { english: "What you can lose", figure: "!", note: "गिरवी", officer: "what is pledged, and when it is taken" };
    case "others_owe":
      return { english: "Who else must pay", figure: "2", note: "ज़मानत", officer: "the guarantor pays if she does not" };
    case "can_change":
      return { english: "What can change", figure: "%", note: "बदल सकता है", officer: "the rate, and the instalment with it" };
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
  disambiguate: "Checking the figure",
};
