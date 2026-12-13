// The hosted plan ends a function and its socket at 300 s; leave room for a turn to finish.
export const STREAM_BUDGET_MS = 240_000;
export const MAX_FAILED_STREAMS = 2;

/** What `answer` returns when a call (re)starts (R-TEL-14). */
export type AnswerRung = "stream" | "play_and_record" | "callback";

export function answerRung(failedStreams: number, playAndRecordFailed: boolean): AnswerRung {
  if (failedStreams < MAX_FAILED_STREAMS) {
    return "stream";
  }
  return playAndRecordFailed ? "callback" : "play_and_record";
}

/** At a turn boundary: end this stream so Plivo redirects to a fresh one at the same question (R-TEL-13). */
export function shouldRedirect(streamOpenedAt: number, now: number, atTurnBoundary: boolean): boolean {
  return atTurnBoundary && now - streamOpenedAt >= STREAM_BUDGET_MS;
}

/** A stream counts as failed when it closed before it opened, so a drop mid-call alone does not walk down the ladder. */
export function nextFailedStreams(failedStreams: number, opened: boolean): number {
  return opened ? 0 : failedStreams + 1;
}
