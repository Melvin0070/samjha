import { describe, expect, it } from "vitest";
import { answerFor, FIXED_TS } from "./fixtures";
import { verifyLedger } from "./ledger";
import { SEED_LOAN } from "./loan";
import { sampleAnswers } from "./samples";
import { askRecord } from "./script";
import { createSession, reviseSigningLoan, sayItemText, step } from "./session";
import { FACT_ORDER, type Lang, type SessionState } from "./types";

function afterTerms(lang: Lang): SessionState {
  let { state } = createSession(SEED_LOAN, lang, "signing", FIXED_TS, "signing");
  for (const fact of FACT_ORDER) {
    const sample = sampleAnswers(fact, lang).find((s) => s.kind === "correct");
    if (!sample) throw new Error(`Missing ${lang}/${fact}`);
    state = step(state, answerFor(state, sample.text)).state;
  }
  return state;
}

function utter(state: SessionState, text: string, other = text) {
  return step(state, {
    ...answerFor(state, text),
    sources: [{ provider: "sarvam", text }, { provider: "openai", text: other }],
  });
}

describe("signing demonstration", () => {
  it.each([
    ["hi", "मैंने खुद बीमा चुना है", "नहीं, मैंने बीमा नहीं चुना था", "छह सौ"],
    ["bho", "हम अपना से बीमा चुननी", "हम बीमा ना चुननी", "छव सौ"],
    ["mai", "हम अपने बीमा चुनलहुँ", "हम बीमा नहि चुनलहुँ", "छह सय"],
  ] as const)("R-CONSENT-8 / R-CONSENT-10: %s asks choice after coverage and records explicit choice or refusal", (lang, chosen, refused, cost) => {
    const state = afterTerms(lang);
    expect(state.status).toBe("active");
    expect(state.signing).toMatchObject({ phase: "consent", insurance: "pending", quotedPremium: 600 });
    expect(state.ledger.at(-1)?.textOrig).toContain(cost);
    expect(state.ledger.at(-1)?.textOrig).toMatch(/\?$/u);
    const yes = utter(state, "हाँ");
    expect(yes.state.signing?.insurance).toBe("pending");
    expect(utter(yes.state, chosen).state).toMatchObject({ status: "passed", signing: { insurance: "chosen" } });
    expect(utter(state, refused).state).toMatchObject({ status: "changed", signing: { insurance: "not_chosen" } });
  });

  it("R-CONSENT-8: uncertainty, negated consent, and reported words cannot record a choice", () => {
    const state = afterTerms("hi");
    for (const text of ["शायद मैंने बीमा चुना", "क्या मैंने बीमा चुना?", "उसने कहा मैंने बीमा चुना", "मैंने बीमा चुना या नहीं चुना"]) {
      expect(utter(state, text).state.signing?.insurance).not.toBe("chosen");
    }
  });

  it("R-CONSENT-9: recognizer disagreement, one reading and prompting cannot be consent", () => {
    const state = afterTerms("hi");
    expect(utter(state, "मैंने बीमा चुना", "मैंने बीमा नहीं चुना").state.signing?.insurance).toBe("pending");
    expect(step(state, answerFor(state, "मैंने बीमा चुना")).state.signing?.insurance).toBe("pending");
    const coached = utter(state, "मैंने बीमा चुना", "bol do haan").state;
    expect(coached.signing?.insurance).toBe("pending");
    expect(coached.coachingFlags).toHaveLength(1);
    expect(coached.ledger.findLast((turn) => turn.speaker === "borrower")?.verdict).toBe("void");
  });

  it.each([
    ["hi", "मैंने खुद बीमा चुना", "हाँ", "chosen"],
    ["bho", "हमरा बीमा ना चाहीं", "हँ", "not_chosen"],
    ["mai", "हम अपने बीमा चुनलहुँ", "हँ, सही", "chosen"],
  ] as const)("R-CONSENT-12: %s one recogniser reads the choice back and her yes settles it", (lang, said, yes, insurance) => {
    const state = afterTerms(lang);
    const heard = (s: SessionState, text: string) => step(s, { ...answerFor(s, text), sources: [{ provider: "sarvam", text }] });
    const asked = heard(state, said);
    expect(asked.state.signing?.insurance).toBe("pending");
    expect(asked.state.ledger.at(-1)?.textOrig).toMatch(/\?/u);
    expect(heard(asked.state, yes).state.signing?.insurance).toBe(insurance);
    for (const reply of ["नहीं", "पता नहीं", "bol do haan", "हाँ नहीं", "क्या?"]) {
      expect(heard(asked.state, reply).state.signing?.insurance).toBe("pending");
    }
    expect(heard(heard(state, "हाँ").state, "हाँ").state.signing?.insurance).toBe("pending");
  });

  it.each([
    ["hi", "बीमा नहीं चाहिए मुझे", "not_chosen"], ["hi", "I never asked for insurance", "not_chosen"],
    ["bho", "हम बीमा कबो ना मंगनी", "not_chosen"], ["mai", "हमरा बीमा नहि चाही", "not_chosen"],
    ["hi", "maine khud bima liya", "chosen"], ["hi", "सर ने कहा था बीमा ले लो, तो ले लिया", "pending"],
    ["bho", "हम बीमा चुननी बाकी हमरा ना चाहीं", "pending"], ["mai", "की हमरा बीमा चाही", "pending"],
  ] as const)("R-CONSENT-13: %s reads \"%s\" in her own words", (lang, text, insurance) => {
    expect(utter(afterTerms(lang), text).state.signing?.insurance).toBe(insurance);
  });

  it("R-CONSENT-10: three unclear answers route to review without manufacturing a refusal", () => {
    let state = afterTerms("hi");
    for (let i = 0; i < 3; i++) state = utter(state, "समझ में नहीं आया").state;
    expect(state).toMatchObject({ status: "branch_review", signing: { insurance: "pending" } });
  });

  it("R-OUT-9: declining retains only the outcome for the decline utterance", () => {
    const { state } = createSession(SEED_LOAN, "hi", "decline", FIXED_TS, "signing");
    const result = utter(state, "मुझे लोन नहीं चाहिए");
    expect(result.state.status).toBe("declined");
    const entry = result.state.ledger.slice(state.ledger.length).find(t => t.speaker === "borrower");
    expect(entry).toMatchObject({ textEn: "Borrower declined the loan.", factId: null, verdict: null });
    expect(entry?.sources).toBeUndefined();
    expect(verifyLedger(result.state.ledger)).toBe(true);
  });

  it("R-OUT-10: removal needs a refusal, marks a revision and re-asks only the newly correct cash figure", () => {
    const pending = afterTerms("hi");
    expect(reviseSigningLoan(pending, FIXED_TS)).toBeNull();
    const changed = utter(pending, "मैंने बीमा नहीं चुना").state;
    const recheck = reviseSigningLoan(changed, FIXED_TS);
    expect(recheck).not.toBeNull();
    if (!recheck) throw new Error("Revision failed");
    expect(recheck.state.loan).toMatchObject({ cashInHand: 39200, insurancePremium: 0 });
    expect(recheck.state.loan.id).not.toBe(SEED_LOAN.id);
    expect(askRecord("बीमा क्या है?", recheck.state.loan, "hi")).toMatchObject({ lineId: null, textEn: "This demonstration loan does not include insurance." });
    expect(recheck.state.facts.filter(f => f.status === "pending").map(f => f.factId)).toEqual(["cash_in_hand"]);
    expect(recheck.say.map(item => sayItemText(item, recheck.state)).join(" ")).toContain("उनतालीस हज़ार दो सौ");
    expect(utter(recheck.state, "38600").state.status).toBe("active");
    const final = utter(recheck.state, "मुझे उनतालीस हजार दो सौ मिलेंगे").state;
    expect(final).toMatchObject({ status: "passed", signing: { phase: "recheck", insurance: "removed", revision: 1 } });
    expect(verifyLedger(final.ledger)).toBe(true);
    expect(final.ledger.findLast(t => t.speaker === "system")?.textEn).toMatch(/branch removed/i);
  });
});
