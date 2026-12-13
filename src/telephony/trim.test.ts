import { describe, expect, it } from "vitest";
import { TEL_RATE } from "./audio";
import { trimLeadingSilence } from "./trim";

const KEEP = 240; // 30 ms at 8 kHz

describe("leading-silence trim (R-TEL-3)", () => {
  it("R-TEL-3: keeps 30 ms before the first sample above the threshold", () => {
    const pcm = new Int16Array(4000);
    pcm[1000] = 5000;
    pcm.fill(50, 0, 1000);
    const out = trimLeadingSilence(pcm, TEL_RATE);
    expect(out.length).toBe(4000 - 1000 + KEEP);
    expect(out[KEEP]).toBe(5000);
  });

  it("R-TEL-3: leaves a clip that starts loud, or is all quiet, unchanged", () => {
    const loud = Int16Array.from([300, 0, 0]);
    expect(trimLeadingSilence(loud, TEL_RATE)).toEqual(loud);
    const quiet = new Int16Array(10);
    expect(trimLeadingSilence(quiet, TEL_RATE).length).toBe(10);
  });
});
