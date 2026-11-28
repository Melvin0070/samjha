import type { Loan } from "./types";

// Illustrative borrower from the Round 1 brief; not a real person or loan.
export const SEED_LOAN: Loan = {
  id: "loan-sunita-001",
  borrowerName: "सुनीता देवी",
  principal: 40000,
  fee: 800,
  insurancePremium: 600,
  cashInHand: 38600,
  instalment: 870,
  instalmentDay: "tue",
  weeks: 52,
  totalRepayment: 45240,
  latePenaltyPerWeek: 50,
  coolingOffDays: 3,
};

export const LOANS: Record<string, Loan> = { [SEED_LOAN.id]: SEED_LOAN };
