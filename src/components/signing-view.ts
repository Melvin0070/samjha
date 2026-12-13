import type { FactId } from "@/core/types";
import type { SessionView } from "@/lib/api-types";

/** While she is asked about the insurance, the screen shows the insurance term, not the last one passed. */
export function shownFact(view: SessionView): { factId: FactId; index: number } {
  if (view.signing?.phase === "consent") {
    const index = view.facts.findIndex((f) => f.factId === "insurance");
    if (index >= 0) return { factId: "insurance", index };
  }
  const index = Math.min(view.factIndex, view.facts.length - 1);
  return { factId: view.facts[index].factId, index };
}

/** The step whose own sample answers the officer's tray offers; the what-if replaces the penalty question (R-FACT-6). */
export function signingPhase(view: SessionView): "consent" | "recheck" | "whatif" | undefined {
  const signing = view.signing;
  const phase = signing?.phase;
  if (phase === "consent" || phase === "recheck") return phase;
  const fact = view.facts[view.factIndex];
  const whatIf = signing?.understanding === true && phase === "terms" && signing.probe === undefined &&
    fact?.factId === "penalty" && fact.status === "pending";
  return whatIf ? "whatif" : undefined;
}

