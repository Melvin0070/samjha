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

/**
 * The voice model's turn detection can split one answer at a pause ("अड़तीस
 * हजार … छह सौ"). Speech that resumes within this long of her stopping is the
 * same answer, so it is held this long before it is sent.
 */
export const ANSWER_GRACE_MS = 600;

/** True when speech starting at `startedMs` continues an answer that paused at `pausedMs`. */
export function continuesAnswer(pausedMs: number | null, startedMs: number): boolean {
  return pausedMs !== null && startedMs - pausedMs <= ANSWER_GRACE_MS;
}

/** A recording's start echoing back through the speaker is taken for her speaking this soon after. */
export const RECORDING_ECHO_MS = 1200;

/**
 * Whether her turn starting at `startedMs` is taken while a checked recording
 * that began at `recordingSinceMs` plays (null: none is playing). Echo
 * cancellation does not always cover the page's own audio, and a recording
 * that hears itself would cut itself off.
 */
export function heardOverRecording(recordingSinceMs: number | null, startedMs: number): boolean {
  return recordingSinceMs === null || startedMs - recordingSinceMs > RECORDING_ECHO_MS;
}
