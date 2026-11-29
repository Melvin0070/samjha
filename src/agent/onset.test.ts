import { describe, expect, it } from "vitest";
import { clipStart, MAX_REACH_MS, speechOnset } from "./onset";
import type { Frame } from "./onset";

const FRAME_MS = 100;
const QUIET = 0.002;
const LOUD = 0.2;
const PREROLL_MS = 700;

/** One frame per entry, the first ending at 100 ms. */
function frames(levels: readonly number[]): Frame[] {
  return levels.map((rms, i) => ({ endMs: (i + 1) * FRAME_MS, ms: FRAME_MS, rms }));
}

function room(quietFrames: number, loudFrames: number, quiet = QUIET): Frame[] {
  return frames([...Array<number>(quietFrames).fill(quiet), ...Array<number>(loudFrames).fill(LOUD)]);
}

describe("speechOnset", () => {
  it("R-VOICE-9: finds her first word when the model reports her turn late", () => {
    // 3 s of quiet, then she speaks from 3000 ms; the report arrives 1200 ms in.
    const onset = speechOnset(room(30, 12), 4200);
    expect(onset).toBeLessThanOrEqual(3000);
    expect(onset).toBeGreaterThan(2700);
  });

  it("R-VOICE-9: a short pause inside her sentence does not end the walk back", () => {
    const levels = [...Array<number>(30).fill(QUIET), LOUD, LOUD, LOUD, QUIET, QUIET, LOUD, LOUD, LOUD, LOUD];
    expect(speechOnset(frames(levels), 3900)).toBeLessThanOrEqual(3000);
  });

  it("R-VOICE-9: never reaches back past the limit, however long she has been speaking", () => {
    const onset = speechOnset(room(30, 40), 7000);
    expect(onset).toBeGreaterThanOrEqual(7000 - MAX_REACH_MS - 2 * FRAME_MS);
  });

  it("R-VOICE-9: steady room noise is not taken for her voice", () => {
    expect(speechOnset(room(40, 0, 0.05), 4000)).toBeNull();
  });
});

describe("clipStart", () => {
  it("R-VOICE-9: starts at her first word when that is earlier than the fixed pre-roll", () => {
    const start = clipStart(room(30, 12), 4200, PREROLL_MS, 0);
    expect(start).toBeLessThanOrEqual(3000);
  });

  it("R-VOICE-9: never starts later than the fixed pre-roll", () => {
    expect(clipStart(room(40, 2), 4200, PREROLL_MS, 0)).toBe(4200 - PREROLL_MS);
    expect(clipStart(room(40, 0), 4000, PREROLL_MS, 0)).toBe(4000 - PREROLL_MS);
  });

  it("R-VOICE-9: does not reach back into Samjha's own speech", () => {
    // Loud since 2000 ms, but Samjha was speaking until 3200 ms.
    expect(clipStart(room(20, 22), 4200, PREROLL_MS, 3200)).toBe(3200);
    expect(clipStart(room(20, 22), 4200, PREROLL_MS, null)).toBe(4200 - PREROLL_MS);
  });

  it("R-VOICE-9: a quick reply inside the pre-roll still starts no earlier than Samjha went quiet", () => {
    expect(clipStart(room(40, 2), 4200, PREROLL_MS, 3800)).toBe(3800);
  });
});
