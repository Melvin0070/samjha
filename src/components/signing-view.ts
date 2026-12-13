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

export function signingPhase(view: SessionView): "consent" | "recheck" | undefined {
  const phase = view.signing?.phase;
  return phase === "consent" || phase === "recheck" ? phase : undefined;
}

