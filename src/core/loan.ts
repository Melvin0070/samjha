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

// A second illustrative loan with different figures, weeks and day. It exists to
// show that nothing in the check is written for one loan: the lines, the
// grader, the guard and Ask Samjha all read these numbers.
export const SECOND_LOAN: Loan = {
  id: "loan-rekha-002",
  borrowerName: "रेखा कुमारी",
  principal: 25000,
  fee: 500,
  insurancePremium: 400,
  cashInHand: 24100,
  instalment: 560,
  instalmentDay: "fri",
  weeks: 50,
  totalRepayment: 28000,
  latePenaltyPerWeek: 30,
  coolingOffDays: 3,
};

export const LOANS: Record<string, Loan> = { [SEED_LOAN.id]: SEED_LOAN, [SECOND_LOAN.id]: SECOND_LOAN };
