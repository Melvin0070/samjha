import { SEED_LOAN } from "./loan";
import { signingSample } from "./signing-samples";
import type { Loan, SessionState } from "./types";

/** Fixed synthetic dataset only. A reused ID never authorizes the old audio for new terms. */
export function isSeedTerms(loan: Loan): boolean {
  return (Object.keys(SEED_LOAN) as (keyof Loan)[]).every((key) => loan[key] === SEED_LOAN[key]);
}

export function isSeedRevision(state: SessionState): boolean {
  return state.signing?.phase === "recheck" && state.signing.insurance === "removed" && state.signing.revision === 1 &&
    state.signing.quotedPremium === SEED_LOAN.insurancePremium && state.loan.id === `${SEED_LOAN.id}-r1` &&
    state.loan.insurancePremium === 0 && state.loan.cashInHand === SEED_LOAN.principal - SEED_LOAN.fee &&
    isSeedTerms({ ...state.loan, id: SEED_LOAN.id, insurancePremium: SEED_LOAN.insurancePremium, cashInHand: SEED_LOAN.cashInHand });
}

/** The public specimen contains exactly the seed refusal and one tested revision. */
export function demoSigningAnswer(state: SessionState, id: string): ReturnType<typeof signingSample> | null {
  if (state.status !== "active") return null;
  if (state.signing?.phase === "consent" && state.signing.insurance === "pending" && isSeedTerms(state.loan)) {
    const sample = signingSample(state.lang, "consent");
    return sample.id === id ? sample : null;
  }
  if (isSeedRevision(state) && state.facts[state.factIndex]?.factId === "cash_in_hand") {
    const sample = signingSample(state.lang, "recheck");
    return sample.id === id ? sample : null;
  }
  return null;
}
