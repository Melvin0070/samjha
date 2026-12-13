import type { Loan } from "./types";

/** The loan in this demo is a whole-rupee, fixed-payment snapshot. */
export function loanProblem(loan: Loan): string | null {
  const amounts = [loan.principal, loan.fee, loan.insurancePremium, loan.cashInHand, loan.instalment, loan.weeks,
    loan.totalRepayment, loan.latePenaltyPerWeek, loan.coolingOffDays];
  if (amounts.some((n) => !Number.isSafeInteger(n) || n < 0) || loan.instalment === 0 || loan.weeks === 0) {
    return "These terms need non-negative whole figures and a positive instalment and count.";
  }
  if (loan.principal - loan.fee - loan.insurancePremium !== loan.cashInHand) {
    return "The cash in hand does not equal the loan less the fee and insurance.";
  }
  const repayment = loan.instalment * loan.weeks;
  if (!Number.isSafeInteger(repayment) || repayment !== loan.totalRepayment || repayment < loan.principal) {
    return "The total repayment must equal the instalment times the number of payments and cover principal.";
  }
  return null;
}