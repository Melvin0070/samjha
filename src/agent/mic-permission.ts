/**
 * How long the browser's microphone permission prompt may stay unanswered
 * before the officer is offered the typed and recorded way through (R-FAIL-15).
 */
export const MIC_PROMPT_TIMEOUT_MS = 15_000;

/**
 * Asks for the microphone, and calls `onTimeout` once if the prompt is still
 * open after `timeoutMs`. The request is not abandoned: a late "allow" still
 * resolves, so a caller that has not moved on can carry on with it.
 */
export async function requestMic(
  request: () => Promise<MediaStream>,
  onTimeout: () => void,
  timeoutMs: number = MIC_PROMPT_TIMEOUT_MS,
): Promise<MediaStream> {
  const timer = setTimeout(onTimeout, timeoutMs);
  try {
    return await request();
  } finally {
    clearTimeout(timer);
  }
}
