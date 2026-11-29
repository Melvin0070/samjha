// The browser records WebM, which one of the two recognisers does not accept.
// A spoken question is sent as 16 kHz mono WAV instead, like the answer clips,
// so that both recognisers hear it and can be compared.

const WAV_RATE = 16_000;
const WAV_HEADER_BYTES = 44;
const BYTES_PER_SAMPLE = 2;
const PCM_MAX = 0x7fff;
const BITS_PER_BYTE = 8;

function writeAscii(view: DataView, offset: number, text: string): void {
  for (let i = 0; i < text.length; i += 1) {
    view.setUint8(offset + i, text.charCodeAt(i));
  }
}

/** Mono 16-bit PCM WAV bytes for samples in the range -1 to 1. */
export function encodeWav(samples: Float32Array, sampleRate: number = WAV_RATE): ArrayBuffer {
  const dataBytes = samples.length * BYTES_PER_SAMPLE;
  const buffer = new ArrayBuffer(WAV_HEADER_BYTES + dataBytes);
  const view = new DataView(buffer);
  writeAscii(view, 0, "RIFF");
  view.setUint32(4, WAV_HEADER_BYTES - 8 + dataBytes, true);
  writeAscii(view, 8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * BYTES_PER_SAMPLE, true);
  view.setUint16(32, BYTES_PER_SAMPLE, true);
  view.setUint16(34, BYTES_PER_SAMPLE * BITS_PER_BYTE, true);
  writeAscii(view, 36, "data");
  view.setUint32(40, dataBytes, true);
  let offset = WAV_HEADER_BYTES;
  for (const sample of samples) {
    const clamped = Math.max(-1, Math.min(1, sample));
    view.setInt16(offset, Math.round(clamped * PCM_MAX), true);
    offset += BYTES_PER_SAMPLE;
  }
  return buffer;
}

/**
 * Samples at `fromRate` as samples at `toRate`. Each output sample averages the
 * input it covers, which keeps a 48 kHz microphone from aliasing into the band
 * the recognisers listen to when it is brought down to 16 kHz.
 */
export function resample(samples: Float32Array, fromRate: number, toRate: number): Float32Array {
  if (fromRate === toRate || samples.length === 0) {
    return samples;
  }
  const ratio = fromRate / toRate;
  const out = new Float32Array(Math.max(1, Math.round(samples.length / ratio)));
  for (let i = 0; i < out.length; i += 1) {
    const from = Math.floor(i * ratio);
    const to = Math.min(samples.length, Math.max(from + 1, Math.floor((i + 1) * ratio)));
    let sum = 0;
    for (let j = from; j < to; j += 1) {
      sum += samples[j];
    }
    out[i] = sum / (to - from);
  }
  return out;
}

/** A recording in whatever the browser produced, as 16 kHz mono WAV. */
export async function toWav(recording: Blob): Promise<Blob> {
  const decoder = new AudioContext();
  try {
    const decoded = await decoder.decodeAudioData(await recording.arrayBuffer());
    const frames = Math.max(1, Math.ceil(decoded.duration * WAV_RATE));
    const offline = new OfflineAudioContext(1, frames, WAV_RATE);
    const source = offline.createBufferSource();
    source.buffer = decoded;
    source.connect(offline.destination);
    source.start();
    const rendered = await offline.startRendering();
    return new Blob([encodeWav(rendered.getChannelData(0))], { type: "audio/wav" });
  } finally {
    void decoder.close();
  }
}
