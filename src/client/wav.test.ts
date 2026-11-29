import { describe, expect, it } from "vitest";
import { encodeWav } from "./wav";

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
