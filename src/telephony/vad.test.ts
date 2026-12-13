import { describe, expect, it } from "vitest";
import { FRAME_MS, FRAME_SAMPLES, TEL_RATE } from "./audio";
import { DEFAULT_VAD, Vad, type VadEvent } from "./vad";

const VOICE = 9000;
const HISS = 120;
const ROOM = 1500;
const VOICE_HZ = 220;

/** One frame of a steady tone standing in for a voice, or for the line's noise when it is quiet. */
function frame(amplitude: number, index: number): Int16Array {
  const out = new Int16Array(FRAME_SAMPLES);
  for (let i = 0; i < FRAME_SAMPLES; i += 1) {
    out[i] = Math.round(amplitude * Math.sin((2 * Math.PI * VOICE_HZ * (index * FRAME_SAMPLES + i)) / TEL_RATE));
  }
  return out;
}

/** Feeds stretches of [milliseconds, amplitude] and returns every event with its time. */
function run(vad: Vad, stretches: readonly (readonly [number, number])[]): VadEvent[] {
  const events: VadEvent[] = [];
  let index = 0;
  for (const [ms, amplitude] of stretches) {
    for (let t = 0; t < ms; t += FRAME_MS) {
      index += 1;
      const event = vad.feed(frame(amplitude, index), index * FRAME_MS);
      if (event) {
        events.push(event);
      }
    }
  }
  return events;
}

describe("the call's own ear", () => {
  it("R-TEL-4: her speech opens a turn at its first loud frame and the quiet after it closes the turn", () => {
    const events = run(new Vad(), [
      [1000, HISS],
      [1200, VOICE],
      [1000, HISS],
    ]);
    expect(events).toEqual([
      { type: "start", atMs: 1000 },
      { type: "end", atMs: 2200 },
    ]);
  });

  it("R-TEL-4: a click shorter than the opening time is not a turn", () => {
    const events = run(new Vad(), [
      [1000, HISS],
      [DEFAULT_VAD.openMs - FRAME_MS, VOICE],
      [1000, HISS],
    ]);
    expect(events).toEqual([]);
  });

  it("R-TEL-4: a pause between words shorter than the closing time stays one turn", () => {
    const pause = Math.floor(DEFAULT_VAD.closeMs / FRAME_MS) * FRAME_MS - FRAME_MS;
    const events = run(new Vad(), [
      [1000, HISS],
      [600, VOICE],
      [pause, HISS],
      [600, VOICE],
      [1000, HISS],
    ]);
    expect(events.map((e) => e.type)).toEqual(["start", "end"]);
    expect(events[1]?.atMs).toBe(1000 + 600 + pause + 600);
  });

  it("R-TEL-4: on a noisy line the room does not open a turn, and her voice over it still does", () => {
    const vad = new Vad();
    const events = run(vad, [
      [3000, ROOM],
      [800, VOICE],
      [1000, ROOM],
    ]);
    expect(vad.floor).toBeGreaterThan(DEFAULT_VAD.minRms);
    expect(events.map((e) => e.type)).toEqual(["start", "end"]);
    expect(events[0]?.atMs).toBe(3000);
  });

  it("R-TEL-4: a soft syllable inside her speech does not close the turn", () => {
    const events = run(new Vad(), [
      [1000, HISS],
      [400, VOICE],
      [600, VOICE * 0.08],
      [400, VOICE],
      [1000, HISS],
    ]);
    expect(events.map((e) => e.type)).toEqual(["start", "end"]);
  });
});

describe("the detector's timings", () => {
  it("R-TEL-4: opens after 100 ms of speech and closes after 350 ms of quiet, as the sktm agent's Silero settings", () => {
    expect(DEFAULT_VAD.openMs).toBe(100);
    expect(DEFAULT_VAD.closeMs).toBe(350);
  });
});
