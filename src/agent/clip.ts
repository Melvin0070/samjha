// Keeps the last stretch of microphone audio so an answer can be cut out once
// the voice model reports where her turn started and stopped.

import { encodeWav, resample } from "@/client/wav";
import { clipStart } from "./onset";
import type { Frame } from "./onset";

/** What the recognisers are sent. */
const CLIP_RATE = 16_000;
const RING_MS = 45_000;
const WORKLET_URL = "/agent/capture-worklet.js";
const LEVEL_GAIN = 4;
const MS_PER_SECOND = 1000;

interface Block {
  /** performance.now() when the block arrived, i.e. roughly when its last sample was spoken. */
  endMs: number;
  samples: Float32Array;
  rms: number;
}

function joined(blocks: readonly Block[]): Float32Array {
  let total = 0;
  for (const block of blocks) {
    total += block.samples.length;
  }
  const out = new Float32Array(total);
  let offset = 0;
  for (const block of blocks) {
    out.set(block.samples, offset);
    offset += block.samples.length;
  }
  return out;
}

function rmsOf(samples: Float32Array): number {
  let sum = 0;
  for (const s of samples) {
    sum += s * s;
  }
  return Math.sqrt(sum / samples.length);
}

export class ClipRecorder {
  private readonly ctx: AudioContext;
  private readonly node: AudioWorkletNode;
  private readonly source: MediaStreamAudioSourceNode;
  private blocks: Block[] = [];

  private constructor(
    ctx: AudioContext,
    source: MediaStreamAudioSourceNode,
    node: AudioWorkletNode,
    onLevel: (level: number) => void,
    onBlock?: (samples: Float32Array, sampleRate: number, endMs: number) => void,
  ) {
    this.ctx = ctx;
    this.source = source;
    this.node = node;
    node.port.onmessage = (event: MessageEvent<Float32Array>) => {
      const now = performance.now();
      const rms = rmsOf(event.data);
      this.blocks.push({ endMs: now, samples: event.data, rms });
      while (this.blocks[0] && this.blocks[0].endMs < now - RING_MS) {
        this.blocks.shift();
      }
      onLevel(Math.min(1, rms * LEVEL_GAIN));
      onBlock?.(event.data, ctx.sampleRate, now);
    };
  }

  static async create(
    stream: MediaStream,
    onLevel: (level: number) => void,
    onBlock?: (samples: Float32Array, sampleRate: number, endMs: number) => void,
  ): Promise<ClipRecorder> {
    // At the device's own rate: Firefox refuses to connect a microphone to a context at any other
    // rate, so the clip is brought to 16 kHz when it is cut instead.
    const ctx = new AudioContext();
    try {
      await ctx.audioWorklet.addModule(WORKLET_URL);
      const node = new AudioWorkletNode(ctx, "samjha-capture");
      const source = ctx.createMediaStreamSource(stream);
      source.connect(node);
      await ctx.resume();
      return new ClipRecorder(ctx, source, node, onLevel, onBlock);
    } catch (error) {
      void ctx.close();
      throw error;
    }
  }

  /** Where to start cutting an answer the model reported at `reportedMs` (R-VOICE-9). */
  private blockMs(block: Block): number {
    return (block.samples.length / this.ctx.sampleRate) * MS_PER_SECOND;
  }

  answerStart(reportedMs: number, prerollMs: number, quietSinceMs: number | null): number {
    const frames: Frame[] = this.blocks.map((b) => ({ endMs: b.endMs, ms: this.blockMs(b), rms: b.rms }));
    return clipStart(frames, reportedMs, prerollMs, quietSinceMs);
  }

  /** Audio between two performance.now() times, or null when nothing was captured there. */
  cut(startMs: number, endMs: number): { blob: Blob; durationMs: number } | null {
    const inside = this.blocks.filter((b) => b.endMs > startMs && b.endMs - this.blockMs(b) < endMs);
    if (inside.length === 0) {
      return null;
    }
    let durationMs = 0;
    for (const block of inside) {
      durationMs += this.blockMs(block);
    }
    const samples = resample(joined(inside), this.ctx.sampleRate, CLIP_RATE);
    return { blob: new Blob([encodeWav(samples, CLIP_RATE)], { type: "audio/wav" }), durationMs };
  }

  close(): void {
    this.node.port.onmessage = null;
    this.source.disconnect();
    this.node.disconnect();
    void this.ctx.close();
  }
}
