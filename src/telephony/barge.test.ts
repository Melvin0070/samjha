import { describe, expect, it } from "vitest";
import { classifyOverlap } from "./barge";

describe("what she says over Samjha's line", () => {
  it("R-TEL-9: a stop word stops the line at once", () => {
    for (const said of ["रुको", "बस", "Stop!", "एक मिनट", "ruko", "रुको, समझ नहीं आया"]) {
      expect(classifyOverlap(said)).toBe("stop");
    }
  });

  it("R-TEL-9: a backchannel while Samjha speaks never stops the line", () => {
    for (const said of ["हाँ", "हम्म", "अच्छा", "ठीक", "हाँ हाँ ठीक है", "haan"]) {
      expect(classifyOverlap(said)).toBe("backchannel");
    }
  });

  it("R-TEL-9: anything else is speech, left to the detector's timing", () => {
    expect(classifyOverlap("बारह हज़ार")).toBe("speech");
    expect(classifyOverlap("")).toBe("speech");
  });
});
