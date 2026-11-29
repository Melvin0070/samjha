// Keeps the last stretch of microphone audio so an answer can be cut out once
// the voice model reports where her turn started and stopped.

import { clipStart } from "./onset";
import type { Frame } from "./onset";

const SAMPLE_RATE = 16_000;
const RING_MS = 45_000;
const WORKLET_URL = "/agent/capture-worklet.js";
const WAV_HEADER_BYTES = 44;
const BYTES_PER_SAMPLE = 2;
const PCM_MAX = 0x7fff;
const LEVEL_GAIN = 4;
const MS_PER_SECOND = 1000;

interface Block {
  /** performance.now() when the block arrived, i.e. roughly when its last sample was spoken. */
  endMs: number;
  samples: Float32Array;
  rms: number;
}

function blockMs(block: Block): number {
  return (block.samples.length / SAMPLE_RATE) * MS_PER_SECOND;
}

function writeAscii(view: DataView, offset: number, text: string): void {
  for (let i = 0; i < text.length; i += 1) {
    view.setUint8(offset + i, text.charCodeAt(i));
  }
}

function encodeWav(blocks: readonly Block[]): Blob {
  let total = 0;
  for (const block of blocks) {
    total += block.samples.length;
  }
  const dataBytes = total * BYTES_PER_SAMPLE;
  const view = new DataView(new ArrayBuffer(WAV_HEADER_BYTES + dataBytes));
  writeAscii(view, 0, "RIFF");
  view.setUint32(4, WAV_HEADER_BYTES - 8 + dataBytes, true);
  writeAscii(view, 8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, SAMPLE_RATE, true);
  view.setUint32(28, SAMPLE_RATE * BYTES_PER_SAMPLE, true);
  view.setUint16(32, BYTES_PER_SAMPLE, true);
  view.setUint16(34, BYTES_PER_SAMPLE * 8, true);
  writeAscii(view, 36, "data");
  view.setUint32(40, dataBytes, true);
  let offset = WAV_HEADER_BYTES;
  for (const block of blocks) {
    for (const sample of block.samples) {
      const clamped = Math.max(-1, Math.min(1, sample));
      view.setInt16(offset, Math.round(clamped * PCM_MAX), true);
      offset += BYTES_PER_SAMPLE;
    }
  }
  return new Blob([view], { type: "audio/wav" });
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
  private blocks: Block[] = [];

  private constructor(ctx: AudioContext, node: AudioWorkletNode, onLevel: (level: number) => void) {
    this.ctx = ctx;
    this.node = node;
    node.port.onmessage = (event: MessageEvent<Float32Array>) => {
      const now = performance.now();
      const rms = rmsOf(event.data);
      this.blocks.push({ endMs: now, samples: event.data, rms });
      while (this.blocks[0] && this.blocks[0].endMs < now - RING_MS) {
        this.blocks.shift();
      }
      onLevel(Math.min(1, rms * LEVEL_GAIN));
    };
  }

  static async create(stream: MediaStream, onLevel: (level: number) => void): Promise<ClipRecorder> {
    // The context resamples the microphone to 16 kHz, which is what the recognisers want.
    const ctx = new AudioContext({ sampleRate: SAMPLE_RATE });
    try {
      await ctx.audioWorklet.addModule(WORKLET_URL);
      const node = new AudioWorkletNode(ctx, "samjha-capture");
      ctx.createMediaStreamSource(stream).connect(node);
      await ctx.resume();
      return new ClipRecorder(ctx, node, onLevel);
    } catch (error) {
      void ctx.close();
      throw error;
    }
  }

  /** Where to start cutting an answer the model reported at `reportedMs` (R-VOICE-9). */
  answerStart(reportedMs: number, prerollMs: number, quietSinceMs: number | null): number {
    const frames: Frame[] = this.blocks.map((b) => ({ endMs: b.endMs, ms: blockMs(b), rms: b.rms }));
    return clipStart(frames, reportedMs, prerollMs, quietSinceMs);
  }

  /** Audio between two performance.now() times, or null when nothing was captured there. */
  cut(startMs: number, endMs: number): { blob: Blob; durationMs: number } | null {
    const inside = this.blocks.filter((b) => b.endMs > startMs && b.endMs - blockMs(b) < endMs);
    if (inside.length === 0) {
      return null;
    }
    let durationMs = 0;
    for (const block of inside) {
      durationMs += blockMs(block);
    }
    return { blob: encodeWav(inside), durationMs };
  }

  close(): void {
    this.node.port.onmessage = null;
    this.node.disconnect();
    void this.ctx.close();
  }
}
