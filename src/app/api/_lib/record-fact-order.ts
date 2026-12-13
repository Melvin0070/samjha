import { checkFacts, isClauseFact } from "@/core/check-facts";
import { FACT_ORDER, type FactId, type Loan } from "@/core/types";

export function recordFactOrder(loan: Loan): FactId[] | null {
  if (loan.clauses !== undefined && !Array.isArray(loan.clauses)) return null;
  try {
    const facts = checkFacts(loan);
    if (new Set(facts).size !== facts.length || !facts.slice(FACT_ORDER.length).every(isClauseFact)) return null;
    return facts;
  } catch {
    return null;
  }
}
