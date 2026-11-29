/** Shorter than this is a cough or a chair, not an answer. */
export const MIN_ANSWER_MS = 450;

export type AnswerDecision = "submit" | "say-again" | "ignore";

/**
 * What to do when her turn ends (R-FAIL-2). A sound too short to be an answer
 * is not sent for grading. If it cut Samjha off, the lines are said again
 * rather than leaving her in silence; otherwise nothing happens and she is
 * still being listened to.
 */
export function decideAnswer(heardMs: number, hasClip: boolean, interrupted: boolean): AnswerDecision {
  if (hasClip && heardMs >= MIN_ANSWER_MS) {
    return "submit";
  }
  return interrupted ? "say-again" : "ignore";
}
