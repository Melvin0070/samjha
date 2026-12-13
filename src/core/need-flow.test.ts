import { describe, expect, it } from "vitest";
import { answerFor, FIXED_TS } from "./fixtures";
import { SEED_LOAN } from "./loan";
import { needText, SEED_NEED } from "./need";
import { createSession, sayItemText, step } from "./session";
import { LANGS, type SessionState, type StepResult } from "./types";

const AMOUNT_WORDS = { hi: "तीस हज़ार", bho: "तीस हज़ार", mai: "तीस हज़ार" } as const;
const SANCTIONED_WORDS = { hi: "चालीस हज़ार", bho: "चालीस हज़ार", mai: "चालीस हज़ार" } as const;

function typed(state: SessionState, text: string): StepResult {
  return step(state, { ...answerFor(state, text), channel: "typed" });
}

function said(result: StepResult): string {
  return result.say.map((item) => sayItemText(item, result.state)).join(" ");
}

describe("her stated need at signing", () => {
  for (const lang of LANGS) {
    it(`R-NEED-2: ${lang} says both figures and a lower figure ends the check as changed`, () => {
      const open = createSession(SEED_LOAN, lang, "u", FIXED_TS, "signing", false, SEED_NEED);
      expect(open.state.need?.amountChoice).toBe("asking");
      expect(said(open)).toContain(needText(lang, SEED_LOAN, "amountChoice", SEED_NEED));
      const r = typed(open.state, AMOUNT_WORDS[lang]);
      expect(r.state.status).toBe("changed");
      expect(r.state.need?.amountChoice).toBe("lower");
      expect(said(r)).toBe(needText(lang, SEED_LOAN, "amountLower", SEED_NEED));
    });

    it(`R-NEED-2: ${lang} the sanctioned figure goes on to the first term`, () => {
      const open = createSession(SEED_LOAN, lang, "u", FIXED_TS, "signing", false, SEED_NEED);
      const r = typed(open.state, SANCTIONED_WORDS[lang]);
      expect(r.state.status).toBe("active");
      expect(r.state.need?.amountChoice).toBe("sanctioned");
      expect(r.say.some((item) => item.kind === "fixed" && item.lineId === "ask.cash_in_hand")).toBe(true);
    });
  }

  it("R-NEED-2: recognisers that disagree, or three unclear answers, never settle the amount", () => {
    let state = createSession(SEED_LOAN, "hi", "u", FIXED_TS, "signing", false, SEED_NEED).state;
    const split = step(state, { ...answerFor(state, "तीस हज़ार"), channel: "voice",
      sources: [{ provider: "a", text: "तीस हज़ार" }, { provider: "b", text: "चालीस हज़ार" }] });
    expect(split.state.status).toBe("active");
    expect(split.state.need?.tries).toBe(1);
    state = split.state;
    for (let i = 0; i < 2; i += 1) state = typed(state, "पता नहीं").state;
    expect(state.status).toBe("branch_review");
  });

  it("R-NEED-7: her answers are kept in her words; no amount question when she needs all of it", () => {
    const need = { ...SEED_NEED, amount: 40000 };
    const open = createSession(SEED_LOAN, "hi", "u", FIXED_TS, "signing", false, need);
    expect(open.state.need).toMatchObject({ purpose: SEED_NEED.purpose, amountChoice: "not_asked" });
    expect(open.say.some((item) => item.kind === "fixed" && item.lineId === "ask.cash_in_hand")).toBe(true);
  });

  it("R-NEED-4: someone else repaying is recorded and she is told she owes, never blocked", () => {
    const need = { ...SEED_NEED, amount: 40000, repayer: "मेरे पति भरेंगे" };
    const open = createSession(SEED_LOAN, "hi", "u", FIXED_TS, "signing", false, need);
    expect(open.state.need?.tags).toContain("other_repayer");
    expect(said(open)).toContain(needText("hi", SEED_LOAN, "youOwe"));
    expect(open.state.status).toBe("active");
  });

  it("R-NEED-2: without a stated need the signing check is unchanged", () => {
    const open = createSession(SEED_LOAN, "hi", "u", FIXED_TS, "signing");
    expect(open.state.need).toBeUndefined();
  });
});
