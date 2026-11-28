import type { FactId, Loan } from "@/core/types";

/** Biases ASR toward the numbers she is expected to say for this fact. */
export function asrKeyterms(factId: FactId, loan: Loan): string[] {
  switch (factId) {
    case "cash_in_hand":
      return [String(loan.cashInHand), String(loan.principal)];
    case "instalment":
      return [String(loan.instalment), "मंगलवार"];
    case "weeks":
      return [String(loan.weeks), "बावन"];
    case "total":
      return [String(loan.totalRepayment)];
    case "penalty":
      return [String(loan.latePenaltyPerWeek), "पचास"];
    default:
      return ["बीमा", "कर्ज माफ"];
  }
}
