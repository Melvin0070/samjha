// Turn-taking for the signing check on a live microphone. Pure: blocks of
// microphone audio arrive with their time, and this says when she started,
// when her answer ended, and when she has been silent too long. The signing
// check plays issued audio only, so there is no voice model to report turns
// (ADR 0013); the phone channel's own ear, `Vad`, does it instead.

import { FRAME_MS } from "@/telephony/audio";
import { DEFAULT_VAD, Vad } from "@/telephony/vad";
import type { VadOptions } from "@/telephony/vad";

/** With no answer for this long after the question, the question is asked again. */
export const SILENCE_MS = 8000;
/** An answer is cut at this length even if the room never goes quiet. */
export const MAX_ANSWER_MS = 15_000;
/** Kept before her first loud frame, so a soft first syllable is not clipped. */
export const PREROLL_MS = 300;
/**
 * While Samjha's line plays, her voice must stand this loud before it counts as
 * an interruption. The browser cancels most of the echo, but on a phone's own
 * loudspeaker the rest is loud; 0.06 let it cut Samjha off mid-line.
 */
export const SPEAKER_GUARD_RMS = 0.1;
/**
 * Over Samjha's line, a sound must last this long before it stops the line. A
 * burst of loudspeaker echo or a cough is shorter, and is dropped, not graded.
 */
export const INTERRUPT_MS = 400;

const PCM_MAX = 32_767;
const MS_PER_SECOND = 1000;

export type MicEvent =
  /** She began to speak; `overSamjha` means she cut into a line, which should stop. */
  | { type: "start"; overSamjha: boolean }
  | { type: "answer"; startMs: number; endMs: number; overSamjha: boolean }
  | { type: "silence" };

/** Splits one block of float samples into 20 ms frames of 16-bit audio, the unit `Vad` reads. */
export function framesOf(samples: Float32Array, sampleRate: number): Int16Array[] {
  const size = Math.max(1, Math.round((sampleRate * FRAME_MS) / MS_PER_SECOND));
  const frames: Int16Array[] = [];
  for (let at = 0; at + size <= samples.length; at += size) {
    const frame = new Int16Array(size);
    for (let i = 0; i < size; i++) {
      const s = Math.max(-1, Math.min(1, samples[at + i] ?? 0));
      frame[i] = Math.round(s * PCM_MAX);
    }
    frames.push(frame);
  }
  return frames;
}

export class MicTurns {
  private readonly vad: Vad;
  private startMs: number | null = null;
  private overSamjha = false;
  /** Heard over Samjha's line but not yet long enough to count as her. */
  private pending = false;
  private waitingSince: number | null = null;
  /** No turns are taken: an answer is being checked, or the officer holds the talk key. */
  paused = false;

  constructor(options: VadOptions = DEFAULT_VAD) {
    this.vad = new Vad(options);
  }

  /** The question has been asked: from now on silence counts against her. */
  listen(nowMs: number): void {
    this.waitingSince = nowMs;
  }

  /** Forgets any half-heard answer, e.g. after the turn was posted by hand. */
  reset(): void {
    this.startMs = null;
    this.overSamjha = false;
    this.pending = false;
    this.waitingSince = null;
  }

  /** Takes one block that ended at `endMs`; `samjhaSpeaking` is true while a line plays. */
  feed(samples: Float32Array, sampleRate: number, endMs: number, samjhaSpeaking: boolean): MicEvent[] {
    this.vad.guardRms = samjhaSpeaking ? SPEAKER_GUARD_RMS : 0;
    const frames = framesOf(samples, sampleRate);
    const events: MicEvent[] = [];
    let frameEnd = endMs - frames.length * FRAME_MS;
    for (const frame of frames) {
      frameEnd += FRAME_MS;
      const event = this.vad.feed(frame, frameEnd);
      if (this.paused) {
        continue;
      }
      if (event?.type === "start" && this.startMs === null) {
        this.startMs = event.atMs;
        this.overSamjha = samjhaSpeaking;
        this.pending = samjhaSpeaking;
        this.waitingSince = null;
        if (!samjhaSpeaking) events.push({ type: "start", overSamjha: false });
      } else if (this.pending && event?.type === "end") {
        this.startMs = null;
        this.overSamjha = false;
        this.pending = false;
      } else if (this.startMs !== null && (event?.type === "end" || frameEnd - this.startMs >= MAX_ANSWER_MS)) {
        const cutEnd = event?.type === "end" ? event.atMs : frameEnd;
        events.push({ type: "answer", startMs: this.startMs - PREROLL_MS, endMs: cutEnd, overSamjha: this.overSamjha });
        this.reset();
      }
      if (this.pending && this.startMs !== null && frameEnd - this.startMs >= INTERRUPT_MS) {
        this.pending = false;
        events.push({ type: "start", overSamjha: true });
      }
    }
    if (!this.paused && this.waitingSince !== null && this.startMs === null && endMs - this.waitingSince >= SILENCE_MS) {
      this.waitingSince = null;
      events.push({ type: "silence" });
    }
    return events;
  }
}
