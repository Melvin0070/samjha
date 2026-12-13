// Tells her voice from the line's own noise, one 20 ms frame at a time. Pure:
// time arrives with each frame. This is the call's own ear for when she starts
// and stops, so a turn can be taken even when no speech service is reachable.

import { FRAME_MS, rms } from "./audio";

export interface VadEvent {
  type: "start" | "end";
  /** On the call's audio clock: where her speech began, or where the quiet after it began. */
  atMs: number;
}

export interface VadOptions {
  /** Speech has to stand this far above the line's floor; on a noisy line that keeps the room out. */
  floorRatio: number;
  /** Never quieter than this, however silent the line: a dead-quiet line would make a breath count. */
  minRms: number;
  /** Loud for this long in a row opens her turn; a click or a cough does not last. */
  openMs: number;
  /** Quiet for this long in a row closes it; shorter is a pause between words. */
  closeMs: number;
}

export const DEFAULT_VAD: VadOptions = { floorRatio: 3, minRms: 0.012, openMs: 100, closeMs: 400 };

/** The quietest fifth of the last few seconds stands for the line's noise. */
const FLOOR_PERCENTILE = 0.2;
const FLOOR_WINDOW_MS = 3000;
const FLOOR_WINDOW_FRAMES = FLOOR_WINDOW_MS / FRAME_MS;
/** Once open, she stays open down to this share of the opening level, so a soft syllable does not close her turn. */
const STAY_OPEN_RATIO = 0.6;

export class Vad {
  private readonly options: VadOptions;
  private readonly levels: number[] = [];
  private open = false;
  private loudMs = 0;
  private quietMs = 0;
  private runStartMs = 0;
  /**
   * A higher bar while Samjha is speaking. A phone sends some of her own line back,
   * quieter than a person speaking into it; this keeps that echo from counting as her voice.
   */
  guardRms = 0;

  constructor(options: VadOptions = DEFAULT_VAD) {
    this.options = options;
  }

  get speaking(): boolean {
    return this.open;
  }

  /** How long it has been quiet inside her open turn; 0 while she is making sound. */
  get quietForMs(): number {
    return this.open ? this.quietMs : 0;
  }

  /** The line's noise level now, from 0 to 1. */
  get floor(): number {
    if (this.levels.length === 0) {
      return 0;
    }
    const sorted = [...this.levels].sort((a, b) => a - b);
    return sorted[Math.floor(sorted.length * FLOOR_PERCENTILE)] ?? 0;
  }

  /** The level a frame has to reach to count as her voice. */
  get threshold(): number {
    const level = Math.max(this.options.minRms, this.guardRms, this.floor * this.options.floorRatio);
    return this.open ? level * STAY_OPEN_RATIO : level;
  }

  /** Takes the frame that ended at `endMs`; says when her speech started or stopped. */
  feed(frame: Int16Array, endMs: number): VadEvent | null {
    const level = rms(frame);
    const loud = level >= this.threshold;
    this.levels.push(level);
    if (this.levels.length > FLOOR_WINDOW_FRAMES) {
      this.levels.shift();
    }
    const startMs = endMs - FRAME_MS;
    return this.open ? this.whileOpen(loud, startMs) : this.whileClosed(loud, startMs);
  }

  private whileClosed(loud: boolean, startMs: number): VadEvent | null {
    if (!loud) {
      this.loudMs = 0;
      return null;
    }
    if (this.loudMs === 0) {
      this.runStartMs = startMs;
    }
    this.loudMs += FRAME_MS;
    if (this.loudMs < this.options.openMs) {
      return null;
    }
    this.open = true;
    this.quietMs = 0;
    return { type: "start", atMs: this.runStartMs };
  }

  private whileOpen(loud: boolean, startMs: number): VadEvent | null {
    if (loud) {
      this.quietMs = 0;
      return null;
    }
    if (this.quietMs === 0) {
      this.runStartMs = startMs;
    }
    this.quietMs += FRAME_MS;
    if (this.quietMs < this.options.closeMs) {
      return null;
    }
    this.open = false;
    this.loudMs = 0;
    return { type: "end", atMs: this.runStartMs };
  }
}
