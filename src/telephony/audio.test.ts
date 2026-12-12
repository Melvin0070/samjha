import { describe, expect, it } from "vitest";
import {
  concat,
  FRAME_SAMPLES,
  MULAW_SILENCE,
  mulawDecode,
  mulawEncode,
  pcmOfBytes,
  pcmOfWav,
  resample,
  rms,
  TEL_RATE,
  toLine,
  wavOf,
} from "./audio";

const HIGH_RATE = 24_000;
const SECOND = 1;
const AMPLITUDE = 12_000;
const VOICE_HZ = 1000;
const ABOVE_PHONE_HZ = 6000;

function tone(hz: number, rate: number, seconds: number, amplitude = AMPLITUDE): Int16Array {
  const out = new Int16Array(Math.round(rate * seconds));
  for (let i = 0; i < out.length; i += 1) {
    out[i] = Math.round(amplitude * Math.sin((2 * Math.PI * hz * i) / rate));
  }
  return out;
}

describe("phone line audio", () => {
  it("R-TEL-2: mu-law silence is zero, and a sample survives the round trip within the codec's step", () => {
    expect(mulawDecode(new Uint8Array([MULAW_SILENCE]))[0]).toBe(0);
    expect(mulawEncode(new Int16Array([0]))[0]).toBe(MULAW_SILENCE);
    const samples = new Int16Array([-32_768, -20_000, -1000, -100, -1, 0, 1, 100, 1000, 20_000, 32_767]);
    const back = mulawDecode(mulawEncode(samples));
    for (const [i, sample] of samples.entries()) {
      // Mu-law is logarithmic: the step is about a sixteenth of the sample's size, and 8 near zero.
      const step = Math.max(8, Math.abs(sample) / 16);
      expect(Math.abs((back[i] ?? 0) - Math.max(-32_635, Math.min(32_635, sample)))).toBeLessThanOrEqual(step);
    }
  });

  it("R-TEL-2: mu-law keeps the sign of every sample", () => {
    const samples = new Int16Array([-5000, 5000, -50, 50]);
    const back = mulawDecode(mulawEncode(samples));
    expect([...back].map(Math.sign)).toEqual([-1, 1, -1, 1]);
  });

  it("R-TEL-2: a voice tone keeps its loudness when brought down to the phone's rate", () => {
    const high = tone(VOICE_HZ, HIGH_RATE, SECOND);
    const low = resample(high, HIGH_RATE, TEL_RATE);
    expect(low.length).toBe(TEL_RATE);
    expect(rms(low) / rms(high)).toBeGreaterThan(0.95);
    expect(rms(low) / rms(high)).toBeLessThan(1.05);
  });

  it("R-TEL-2: sound the phone cannot carry is filtered out, not folded into the voice band", () => {
    const high = tone(ABOVE_PHONE_HZ, HIGH_RATE, SECOND);
    const low = resample(high, HIGH_RATE, TEL_RATE);
    expect(rms(low) / rms(high)).toBeLessThan(0.05);
  });

  it("R-TEL-2: resampling to the same rate changes nothing, and going up keeps the length in step", () => {
    const frame = tone(VOICE_HZ, TEL_RATE, FRAME_SAMPLES / TEL_RATE);
    expect(resample(frame, TEL_RATE, TEL_RATE)).toBe(frame);
    expect(resample(frame, TEL_RATE, 16_000).length).toBe(FRAME_SAMPLES * 2);
  });

  it("R-TEL-2: a clip written as WAV reads back sample for sample", () => {
    const clip = tone(VOICE_HZ, TEL_RATE, 0.1);
    const read = pcmOfWav(wavOf(clip, TEL_RATE));
    expect(read?.rate).toBe(TEL_RATE);
    expect([...(read?.pcm ?? [])]).toEqual([...clip]);
  });

  it("R-TEL-2: a WAV whose declared length runs past its bytes yields the samples that arrived", () => {
    const whole = wavOf(tone(VOICE_HZ, TEL_RATE, 0.1), TEL_RATE);
    const cut = whole.slice(0, whole.length - 100);
    expect(pcmOfWav(cut)?.pcm.length).toBe(TEL_RATE / 10 - 50);
  });

  it("R-TEL-2: bytes that are not 16-bit PCM WAV are refused", () => {
    expect(pcmOfWav(new Uint8Array([1, 2, 3]))).toBeNull();
    expect(pcmOfWav(new TextEncoder().encode("ID3 this is an mp3, not a wav file at all"))).toBeNull();
  });

  it("R-TEL-2: any voice is brought to the line as 8 kHz mu-law, one byte a sample", () => {
    const line = toLine({ pcm: tone(VOICE_HZ, HIGH_RATE, SECOND), rate: HIGH_RATE });
    expect(line.length).toBe(TEL_RATE);
    expect(rms(mulawDecode(line))).toBeGreaterThan(0.2);
  });

  it("R-TEL-2: raw little-endian bytes and joined clips keep their samples", () => {
    expect([...pcmOfBytes(new Uint8Array([0x34, 0x12, 0xff, 0xff]))]).toEqual([0x1234, -1]);
    expect([...concat([new Int16Array([1, 2]), new Int16Array([3])])]).toEqual([1, 2, 3]);
    expect(rms(new Int16Array(0))).toBe(0);
  });
});
