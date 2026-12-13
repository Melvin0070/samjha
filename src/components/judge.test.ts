import { describe, expect, it } from "vitest";
import type { Turn } from "@/core/types";
import { elapsedMs, formatElapsed, formatSeconds, recentEnglish } from "./judge";

function turn(seq: number, speaker: Turn["speaker"], ts: string, textEn: string): Turn {
  return { seq, ts, speaker, lang: "hi", factId: null, textOrig: "x", textEn, verdict: null, prevHash: "", hash: "" };
}

const LEDGER: Turn[] = [
  turn(0, "samjha", "2026-12-13T10:00:00.000Z", "How much cash reaches your hand?"),
  turn(1, "borrower", "2026-12-13T10:00:07.000Z", "Thirty-eight thousand six hundred."),
  turn(2, "system", "2026-12-13T10:00:08.000Z", "Branch note"),
  turn(3, "samjha", "2026-12-13T10:04:05.000Z", "Correct."),
];

describe("judge view", () => {
  it("R-VOICE-11: shows both speakers' English, latest last, without system lines", () => {
    expect(recentEnglish(LEDGER).map((l) => l.speaker)).toEqual(["samjha", "borrower", "samjha"]);
    expect(recentEnglish(LEDGER, 2).map((l) => l.seq)).toEqual([1, 3]);
    expect(formatSeconds(1234)).toBe("1.2 s");
  });

  it("R-VOICE-12: the check's elapsed time runs from its first line to its last", () => {
    expect(elapsedMs(LEDGER)).toBe(245_000);
    expect(formatElapsed(245_000)).toBe("4 min 05 s");
    expect(formatElapsed(12_000)).toBe("12 s");
    expect(elapsedMs([])).toBeNull();
  });
});
