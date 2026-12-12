import { describe, expect, it } from "vitest";
import { answerFor, FIXED_TS } from "./fixtures";
import { SEED_LOAN } from "./loan";
import { createSession, sayItemText, step } from "./session";

const LOAN = SEED_LOAN;

describe("off-script turns", () => {
  it("R-FAIL-12: a repeat request explains the same fact and does not count as a miss", () => {
    const { state } = createSession(LOAN, "hi", "repeat", FIXED_TS);
    const next = step(state, answerFor(state, "could you repeat that please"));
    expect(next.state.facts[0]?.failures).toBe(0);
    expect(next.say.map((line) => sayItemText(line, next.state)).join(" ")).toContain("हाथ में कितने पैसे");
    expect(next.say[0]).toMatchObject({ kind: "fixed", lineId: "explain.cash_in_hand" });
  });

  it("R-FAIL-13: eight uncounted attempts on a signing fact send it to review", () => {
    let { state } = createSession(LOAN, "hi", "bound", FIXED_TS);
    state = { ...state, signing: { phase: "terms", insurance: "pending", quotedPremium: LOAN.insurancePremium, attempts: 0, revision: 0 } };
    for (let attempt = 0; attempt < 7; attempt++) {
      state = step(state, answerFor(state, "फिर से बोलिए")).state;
      expect(state.status).toBe("active");
      expect(state.facts[0]?.failures).toBe(0);
    }
    const last = step(state, answerFor(state, "फिर से बोलिए"));
    expect(last.state.status).toBe("branch_review");
    expect(last.state.facts[0]?.failures).toBe(0);
    expect(last.state.reviewReason).toMatch(/no usable answer/i);
  });
});
