// Where her answer really began. The voice model reports the start of her turn
// some time after her first word, so the clip start is found from the loudness
// of the microphone itself rather than from when that report arrived.

/** Loudness of one stretch of microphone audio. */
export interface Frame {
  /** When the frame ended, on the performance.now() clock. */
  endMs: number;
  ms: number;
  rms: number;
}

/** The quietest fifth of recent audio stands for the room. */
const FLOOR_PERCENTILE = 0.2;
/** Speech has to stand this far above the room; in a loud room that keeps the neighbours out. */
const FLOOR_RATIO = 3;
const MIN_SPEECH_RMS = 0.01;
/** A pause this short is inside her sentence, not before it. */
const MAX_GAP_MS = 250;
/** Reaching further back than this would pull in whatever was said before she spoke. */
export const MAX_REACH_MS = 1500;
const PAD_MS = 150;

function speechThreshold(frames: readonly Frame[]): number {
  const sorted = frames.map((f) => f.rms).sort((a, b) => a - b);
  const floor = sorted[Math.floor(sorted.length * FLOOR_PERCENTILE)] ?? 0;
  return Math.max(MIN_SPEECH_RMS, floor * FLOOR_RATIO);
}

/**
 * R-VOICE-9: the time her speech began, walking back from when the model
 * reported it, or null when nothing loud enough was captured.
 */
export function speechOnset(frames: readonly Frame[], reportedMs: number): number | null {
  const threshold = speechThreshold(frames);
  let onset: number | null = null;
  let gapMs = 0;
  for (let i = frames.length - 1; i >= 0; i -= 1) {
    const frame = frames[i];
    const startMs = frame.endMs - frame.ms;
    if (startMs >= reportedMs) {
      continue;
    }
    if (startMs < reportedMs - MAX_REACH_MS) {
      break;
    }
    if (frame.rms >= threshold) {
      onset = startMs;
      gapMs = 0;
    } else {
      gapMs += frame.ms;
      if (gapMs > MAX_GAP_MS) {
        break;
      }
    }
  }
  return onset === null ? null : onset - PAD_MS;
}

/**
 * Where to start cutting her answer. Never earlier than `quietSinceMs`, and
 * otherwise never later than the fixed pre-roll. `quietSinceMs` is the moment Samjha stopped speaking: her
 * own voice coming back through the microphone carries the figure being asked.
 * `quietSinceMs` is null when she interrupted, and then only the pre-roll is used.
 */
export function clipStart(
  frames: readonly Frame[],
  reportedMs: number,
  prerollMs: number,
  quietSinceMs: number | null,
): number {
  const fixed = reportedMs - prerollMs;
  if (quietSinceMs === null) {
    return fixed;
  }
  const heard = speechOnset(frames, reportedMs);
  // The floor comes last: when Samjha went quiet inside the pre-roll, the pre-roll must not reach past it.
  return Math.max(quietSinceMs, Math.min(fixed, heard ?? fixed));
}
