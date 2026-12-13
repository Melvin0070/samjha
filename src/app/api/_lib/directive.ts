import type { SessionState } from "@/core/types";
import type { ListenMode } from "@/lib/api-types";

/** R-FAIL-8: a fact that drew a second voice is finished on hold-to-talk. */
export function listenMode(state: SessionState): ListenMode {
  const current = state.signing?.phase === "consent" ? "insurance" : state.facts[state.factIndex]?.factId;
  const flagged = state.status === "active" && state.coachingFlags.some((f) => f.factId === current);
  return flagged ? "hold" : "open";
}
