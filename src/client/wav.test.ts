import { describe, expect, it } from "vitest";
import { encodeWav, resample } from "./wav";

const HEADER_BYTES = 44;
const RATE = 16_000;

function ascii(view: DataView, offset: number, length: number): string {
  let text = "";
  for (let i = 0; i < length; i += 1) {
    text += String.fromCharCode(view.getUint8(offset + i));
  }
  return text;
}

describe("encodeWav", () => {
  it("R-ASK-4: a spoken question is sent as 16 kHz mono 16-bit WAV, which both recognisers accept", () => {
    const view = new DataView(encodeWav(new Float32Array(RATE), RATE));
    expect(ascii(view, 0, 4)).toBe("RIFF");
    expect(ascii(view, 8, 8)).toBe("WAVEfmt ");
    expect(view.getUint16(20, true)).toBe(1);
    expect(view.getUint16(22, true)).toBe(1);
    expect(view.getUint32(24, true)).toBe(RATE);
    expect(view.getUint16(34, true)).toBe(16);
    expect(ascii(view, 36, 4)).toBe("data");
    expect(view.getUint32(40, true)).toBe(RATE * 2);
    expect(view.byteLength).toBe(HEADER_BYTES + RATE * 2);
  });

  it("R-ASK-4: samples are scaled to 16 bits and anything out of range is clipped, not wrapped", () => {
    const view = new DataView(encodeWav(new Float32Array([0, 1, -1, 2, -2, 0.5])));
    const at = (i: number) => view.getInt16(HEADER_BYTES + i * 2, true);
    expect([at(0), at(1), at(2), at(3), at(4)]).toEqual([0, 32_767, -32_767, 32_767, -32_767]);
    expect(at(5)).toBe(16_384);
  });
});

describe("resample", () => {
  it("R-VOICE-9: a 48 kHz microphone is brought to 16 kHz with its length in time kept", () => {
    const second = new Float32Array(48_000).fill(0.5);
    const out = resample(second, 48_000, RATE);
    expect(out.length).toBe(RATE);
    expect(out[0]).toBeCloseTo(0.5);
    expect(out.at(-1)).toBeCloseTo(0.5);
  });

  it("R-VOICE-9: a tone above what 16 kHz can carry is averaged away, not folded into speech", () => {
    const nyquist = Float32Array.from({ length: 4800 }, (_, i) => (i % 2 === 0 ? 1 : -1));
    const out = resample(nyquist, 48_000, RATE);
    expect(Math.max(...out.map(Math.abs))).toBeLessThan(0.34);
  });

  it("R-VOICE-9: audio already at 16 kHz passes through unchanged", () => {
    const samples = new Float32Array([0.1, 0.2]);
    expect(resample(samples, RATE, RATE)).toBe(samples);
  });
});
