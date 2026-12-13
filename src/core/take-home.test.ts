import { describe, expect, it } from "vitest";
import { forbiddenSpeech } from "./forbidden-speech";
import { SEED_LOAN } from "./loan";
import { numberToWords } from "./numbers";
import { checkIdentity, isDone, PROACTIVE_TOPICS, type TakeHomeLine, takeHomeText, wantsPerson } from "./take-home";
import type { Lang } from "./types";

const LANGS: readonly Lang[] = ["hi", "bho", "mai"];
const LINES: readonly TakeHomeLine[] = ["intro", "id_question", "id_failed", "readback", "offer", "prompt_more", "not_heard", "goodbye", "person"];

describe("take-home lines", () => {
  it("R-CALL-10: every line in every language is non-empty and passes forbiddenSpeech", () => {
    for (const lang of LANGS) {
      for (const line of LINES) {
        const text = takeHomeText(line, SEED_LOAN, lang);
        expect(text.length).toBeGreaterThan(0);
        expect(forbiddenSpeech(text), `${lang}.${line}`).toBeNull();
      }
    }
  });

  it("R-CALL-12: readback speaks her own figures", () => {
    for (const lang of LANGS) {
      const text = takeHomeText("readback", SEED_LOAN, lang);
      for (const n of [SEED_LOAN.cashInHand, SEED_LOAN.instalment, SEED_LOAN.totalRepayment]) {
        expect(text).toContain(numberToWords(n, lang));
      }
    }
  });

  it("R-CALL-12: offer names three proactive topics", () => {
    expect(PROACTIVE_TOPICS).toHaveLength(3);
  });
});

describe("checkIdentity", () => {
  const amount = String(SEED_LOAN.instalment);
  it("R-CALL-11: matches only when every reading names the instalment", () => {
    expect(checkIdentity([amount, `${amount} रुपये`], SEED_LOAN)).toBe("match");
    expect(checkIdentity([amount, "पता नहीं"], SEED_LOAN)).toBe("unclear");
    expect(checkIdentity(["7", "7"], SEED_LOAN)).toBe("mismatch");
    expect(checkIdentity([], SEED_LOAN)).toBe("unclear");
  });
});

describe("intent words", () => {
  it("R-CALL-10: asks for a person", () => {
    expect(wantsPerson("मुझे किसी इंसान से बात करनी है")).toBe(true);
    expect(wantsPerson("branch se baat karao")).toBe(true);
    expect(wantsPerson("किस्त कब है")).toBe(false);
  });
  it("R-CALL-12: knows when she is done", () => {
    expect(isDone("बस, धन्यवाद")).toBe(true);
    expect(isDone("नहीं और कुछ नहीं")).toBe(true);
    expect(isDone("बस एक बात, बीमा क्या है")).toBe(false);
  });
});
