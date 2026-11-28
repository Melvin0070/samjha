import { describe, expect, it } from "vitest";
import { answerFor } from "@/core/fixtures";
import { SEED_LOAN } from "@/core/loan";
import { parseNumbers } from "@/core/numbers";
import { createSession, step } from "@/core/session";
import { LANGS } from "@/core/types";
import { voiceRules } from "@/core/voice-rules";
import { listenMode } from "./directive";

const TS = "2026-11-29T00:00:00.000Z";

describe("what the voice model is given", () => {
  it("R-GUARD-1: its standing rules carry no figure at all", () => {
    for (const lang of LANGS) {
      expect(parseNumbers(voiceRules(lang))).toEqual([]);
    }
  });
});

describe("listenMode", () => {
  it("R-FAIL-8: a prompted fact goes to hold-to-talk and the next fact is open again", () => {
    let { state } = createSession(SEED_LOAN, "hi", "s1", TS);
    expect(listenMode(state)).toBe("open");

    state = step(state, answerFor(state, "बोलो अड़तीस हज़ार छह सौ", { coaching: "second voice" })).state;
    expect(state.coachingFlags).toHaveLength(1);
    expect(listenMode(state)).toBe("hold");

    state = step(state, answerFor(state, "हाथ में अड़तीस हज़ार छह सौ आएगा")).state;
    expect(state.factIndex).toBe(1);
    expect(listenMode(state)).toBe("open");
  });
});
