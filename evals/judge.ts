// The verdict /api/turn reaches from recogniser readings, with the keyless
// meaning check. Shared by the audio eval and the real-voice harness.

import { combine, gradeDeterministic, rulesMeaning } from "@/core/grader";
import { agree, guardVerdict } from "@/core/guard";
import { SEED_LOAN } from "@/core/loan";
import type { FactId, FactProgress, Verdict } from "@/core/types";
import { heuristicEvidence } from "@/providers/coaching";

function freshProgress(factId: FactId): FactProgress {
  return { factId, status: "pending", failures: 0, conceptsPassed: [] };
}

export function verdictOf(factId: FactId, texts: readonly string[], durationSec: number | null): { verdict: Verdict; agreement: string } {
  const [first, second] = texts;
  const det = gradeDeterministic(factId, first ?? "", SEED_LOAN);
  const secondDet = second === undefined ? null : gradeDeterministic(factId, second, SEED_LOAN);
  const agreement = agree(det, secondDet);
  if (texts.some((t) => heuristicEvidence(t) !== null) || det.coachingCue) {
    return { verdict: "void", agreement };
  }
  const grade = combine(det, rulesMeaning(det, factId, SEED_LOAN), {
    progress: freshProgress(factId),
    pendingReadback: null,
    durationSec,
    loan: SEED_LOAN,
  });
  return { verdict: guardVerdict(grade, agreement, { factId, pendingReadback: null }).verdict, agreement };
}
