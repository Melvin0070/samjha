// Audio for the phone line. Pure: G.711 mu-law, 16-bit PCM, WAV and rate
// conversion. A phone call is 8 kHz mu-law in 20 ms frames; the recognisers
// take WAV and the voices come back at other rates.

export const TEL_RATE = 8000;
export const FRAME_MS = 20;
export const FRAME_SAMPLES = (TEL_RATE * FRAME_MS) / 1000;
/** Mu-law for a sample of zero. */
export const MULAW_SILENCE = 0xff;

const MULAW_BIAS = 0x84;
const MULAW_CLIP = 32_635;
const MULAW_CODES = 256;
const SIGN_BIT = 0x80;
const EXPONENT_MASK = 0x70;
const MANTISSA_MASK = 0x0f;
const TOP_EXPONENT = 7;
const TOP_MASK = 0x4000;
const PCM_LEVELS = 65_536;
const PCM_OFFSET = 32_768;
const PCM_MAX = 32_767;
const BYTE_MASK = 0xff;

function decodeOne(code: number): number {
  const u = ~code & BYTE_MASK;
  const magnitude = (((u & MANTISSA_MASK) << 3) + MULAW_BIAS) << ((u & EXPONENT_MASK) >> 4);
  return (u & SIGN_BIT) === 0 ? magnitude - MULAW_BIAS : MULAW_BIAS - magnitude;
}

function encodeOne(sample: number): number {
  const sign = sample < 0 ? SIGN_BIT : 0;
  const magnitude = Math.min(Math.abs(sample), MULAW_CLIP) + MULAW_BIAS;
  let exponent = TOP_EXPONENT;
  for (let mask = TOP_MASK; (magnitude & mask) === 0 && exponent > 0; mask >>= 1) {
    exponent -= 1;
  }
  const mantissa = (magnitude >> (exponent + 3)) & MANTISSA_MASK;
  return ~(sign | (exponent << 4) | mantissa) & BYTE_MASK;
}

const DECODE = new Int16Array(MULAW_CODES);
for (let code = 0; code < MULAW_CODES; code += 1) {
  DECODE[code] = decodeOne(code);
}

let encodeTable: Uint8Array | null = null;

function encoder(): Uint8Array {
  if (encodeTable === null) {
    encodeTable = new Uint8Array(PCM_LEVELS);
    for (let i = 0; i < PCM_LEVELS; i += 1) {
      encodeTable[i] = encodeOne(i - PCM_OFFSET);
    }
  }
  return encodeTable;
}

export function mulawDecode(bytes: Uint8Array): Int16Array {
  const pcm = new Int16Array(bytes.length);
  for (let i = 0; i < bytes.length; i += 1) {
    pcm[i] = DECODE[bytes[i] ?? MULAW_SILENCE] ?? 0;
  }
  return pcm;
}

export function mulawEncode(pcm: Int16Array): Uint8Array {
  const table = encoder();
  const bytes = new Uint8Array(pcm.length);
  for (let i = 0; i < pcm.length; i += 1) {
    bytes[i] = table[(pcm[i] ?? 0) + PCM_OFFSET] ?? MULAW_SILENCE;
  }
  return bytes;
}

/** Loudness of a stretch of audio, from 0 to 1. */
export function rms(pcm: Int16Array): number {
  if (pcm.length === 0) {
    return 0;
  }
  let sum = 0;
  for (const sample of pcm) {
    sum += sample * sample;
  }
  return Math.sqrt(sum / pcm.length) / PCM_OFFSET;
}

export function concat(parts: readonly Int16Array[]): Int16Array {
  let total = 0;
  for (const part of parts) {
    total += part.length;
  }
  const out = new Int16Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

/** How many zero crossings of the filter each side of a sample; more is sharper and slower. */
const ZERO_CROSSINGS = 10;
/** The filter passes this share of the band below the lower rate's limit, leaving room for its slope. */
const PASS_FRACTION = 0.9;

/**
 * The same sound at another rate. Going down, everything the lower rate cannot
 * carry is filtered out first; without that a voice at 24 kHz folds into noise at 8 kHz.
 */
export function resample(input: Int16Array, fromRate: number, toRate: number): Int16Array {
  if (fromRate === toRate || input.length === 0) {
    return input;
  }
  const step = fromRate / toRate;
  // In cycles per input sample: half the lower of the two rates, less the filter's slope.
  const cutoff = 0.5 * Math.min(1, toRate / fromRate) * PASS_FRACTION;
  const halfWidth = ZERO_CROSSINGS / (2 * cutoff);
  const out = new Int16Array(Math.floor(input.length / step));
  for (let i = 0; i < out.length; i += 1) {
    const centre = i * step;
    const first = Math.max(0, Math.ceil(centre - halfWidth));
    const last = Math.min(input.length - 1, Math.floor(centre + halfWidth));
    let sum = 0;
    let weights = 0;
    for (let n = first; n <= last; n += 1) {
      const x = centre - n;
      const phase = 2 * Math.PI * cutoff * x;
      const sinc = x === 0 ? 1 : Math.sin(phase) / phase;
      const weight = sinc * 0.5 * (1 + Math.cos((Math.PI * x) / halfWidth));
      sum += (input[n] ?? 0) * weight;
      weights += weight;
    }
    const value = weights === 0 ? 0 : sum / weights;
    out[i] = Math.max(-PCM_OFFSET, Math.min(PCM_MAX, Math.round(value)));
  }
  return out;
}

const WAV_HEADER_BYTES = 44;
const BYTES_PER_SAMPLE = 2;
const BITS_PER_SAMPLE = 16;
const WAV_PCM = 1;
const RIFF = 0x52_49_46_46;
const WAVE = 0x57_41_56_45;
const FMT = 0x66_6d_74_20;
const DATA = 0x64_61_74_61;
const CHUNK_HEADER_BYTES = 8;
const RIFF_HEADER_BYTES = 12;
const FMT_MIN_BYTES = 16;

/** Mono 16-bit PCM WAV, which both recognisers accept at the phone's own rate. */
export function wavOf(pcm: Int16Array, rate: number): Uint8Array<ArrayBuffer> {
  const dataBytes = pcm.length * BYTES_PER_SAMPLE;
  const buffer = new ArrayBuffer(WAV_HEADER_BYTES + dataBytes);
  const view = new DataView(buffer);
  view.setUint32(0, RIFF);
  view.setUint32(4, WAV_HEADER_BYTES - CHUNK_HEADER_BYTES + dataBytes, true);
  view.setUint32(8, WAVE);
  view.setUint32(12, FMT);
  view.setUint32(16, FMT_MIN_BYTES, true);
  view.setUint16(20, WAV_PCM, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * BYTES_PER_SAMPLE, true);
  view.setUint16(32, BYTES_PER_SAMPLE, true);
  view.setUint16(34, BITS_PER_SAMPLE, true);
  view.setUint32(36, DATA);
  view.setUint32(40, dataBytes, true);
  for (let i = 0; i < pcm.length; i += 1) {
    view.setInt16(WAV_HEADER_BYTES + i * BYTES_PER_SAMPLE, pcm[i] ?? 0, true);
  }
  return new Uint8Array(buffer);
}

export interface Pcm {
  pcm: Int16Array;
  rate: number;
}

interface WavFormat {
  channels: number;
  rate: number;
}

function readFormat(view: DataView, offset: number, size: number): WavFormat | null {
  if (size < FMT_MIN_BYTES || view.getUint16(offset, true) !== WAV_PCM) {
    return null;
  }
  const channels = view.getUint16(offset + 2, true);
  const bits = view.getUint16(offset + 14, true);
  return channels >= 1 && bits === BITS_PER_SAMPLE ? { channels, rate: view.getUint32(offset + 4, true) } : null;
}

function readSamples(view: DataView, offset: number, size: number, channels: number): Int16Array {
  const frames = Math.floor(size / (BYTES_PER_SAMPLE * channels));
  const pcm = new Int16Array(frames);
  for (let i = 0; i < frames; i += 1) {
    let sum = 0;
    for (let c = 0; c < channels; c += 1) {
      sum += view.getInt16(offset + (i * channels + c) * BYTES_PER_SAMPLE, true);
    }
    pcm[i] = Math.round(sum / channels);
  }
  return pcm;
}

/** The samples of a 16-bit PCM WAV, mixed to one channel, or null when it is anything else. */
export function pcmOfWav(bytes: Uint8Array): Pcm | null {
  if (bytes.length < RIFF_HEADER_BYTES) {
    return null;
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint32(0) !== RIFF || view.getUint32(8) !== WAVE) {
    return null;
  }
  let format: WavFormat | null = null;
  let offset = RIFF_HEADER_BYTES;
  while (offset + CHUNK_HEADER_BYTES <= bytes.length) {
    const id = view.getUint32(offset);
    // A streamed WAV can declare a length it never reached; the bytes that arrived are what there is.
    const size = Math.min(view.getUint32(offset + 4, true), bytes.length - offset - CHUNK_HEADER_BYTES);
    const body = offset + CHUNK_HEADER_BYTES;
    if (id === FMT) {
      format = readFormat(view, body, size);
      if (format === null) {
        return null;
      }
    } else if (id === DATA) {
      return format ? { pcm: readSamples(view, body, size, format.channels), rate: format.rate } : null;
    }
    offset = body + size + (size % 2);
  }
  return null;
}

/** Any PCM brought to the phone line: 8 kHz mu-law. */
export function toLine(audio: Pcm): Uint8Array {
  return mulawEncode(resample(audio.pcm, audio.rate, TEL_RATE));
}

/** Little-endian 16-bit PCM bytes, as the speech services send them raw. */
export function pcmOfBytes(bytes: Uint8Array): Int16Array {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const pcm = new Int16Array(Math.floor(bytes.length / BYTES_PER_SAMPLE));
  for (let i = 0; i < pcm.length; i += 1) {
    pcm[i] = view.getInt16(i * BYTES_PER_SAMPLE, true);
  }
  return pcm;
}
