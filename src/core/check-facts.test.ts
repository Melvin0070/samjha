import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { checkFacts } from "./check-facts";
import { answerFor, FIXED_TS } from "./fixtures";
import { BANK_LOAN, GOLD_LOAN, LOANS, SEED_LOAN } from "./loan";
import { loanProblem } from "./loan-validation";
import { askRecord, lineTextFor } from "./script";
import { createSession, step } from "./session";
import { FACT_ORDER, type FactId, type Lang, type Loan, MAX_CHECK_FACTS, type SessionState } from "./types";

const HERE = __dirname;
const LOAN_TYPE_RE = /gold|सोन|bank|बैंक|microfinance|mfi|jlg|kisan|crop|loan-[a-z]+-\d/iu;

/** Her right answers in Hindi for the two monthly loans, by fact. */
const RIGHT: Record<string, Partial<Record<FactId, string>>> = {
  [GOLD_LOAN.id]: {
    cash_in_hand: "हाथ में उनचास हज़ार दो सौ रुपये मिलेंगे",
    instalment: "हर महीने छियालीस सौ रुपये, दस तारीख को",
    weeks: "बारह महीने तक भरना है",
    total: "कुल पचपन हज़ार दो सौ लौटाने हैं",
    insurance: "मैं न रहूँ तो लोन माफ़ हो जाएगा",
    penalty: "किस्त छूटी तो हर महीने सौ रुपये जुर्माना",
    can_lose: "किस्त नहीं भरी तो मेरे गहने नीलाम हो जाएँगे",
  },
  [BANK_LOAN.id]: {
    cash_in_hand: "हाथ में सत्तानवे हज़ार रुपये मिलेंगे",
    instalment: "हर महीने बानवे सौ रुपये, पाँच तारीख को",
    weeks: "बारह महीने तक भरना है",
    total: "कुल एक लाख दस हज़ार चार सौ लौटाने हैं",
    insurance: "मैं न रहूँ तो लोन माफ़ हो जाएगा",
    penalty: "किस्त छूटी तो हर महीने दो सौ रुपये जुर्माना",
    can_change: "ब्याज बढ़ सकता है तो किस्त भी बढ़ेगी",
    others_owe: "मैं नहीं भरूँगी तो रमेश जी को भरना पड़ेगा",
  },
};

function runAll(loan: Loan, lang: Lang = "hi"): SessionState {
  let state = createSession(loan, lang, `s-${loan.id}`, FIXED_TS).state;
  for (const { factId } of state.facts) {
    const text = RIGHT[loan.id]?.[factId] ?? "";
    state = step(state, answerFor(state, text)).state;
    expect(state.facts.find((f) => f.factId === factId)?.status, `${loan.id} ${factId}: "${text}"`).toBe("passed");
  }
  return state;
}

describe("R-FACT-13 loans and facts as data", () => {
  it("R-FACT-13: a monthly pledged-asset loan runs the whole check with the same code", () => {
    const state = runAll(GOLD_LOAN);
    expect(state.status).toBe("passed");
    expect(state.facts.map((f) => f.factId)).toEqual([...FACT_ORDER, "can_lose"]);
  });

  it("R-FACT-13: a monthly loan with a changing rate and a guarantor runs the whole check", () => {
    const state = runAll(BANK_LOAN);
    expect(state.status).toBe("passed");
    expect(state.facts.map((f) => f.factId)).toEqual([...FACT_ORDER, "can_change", "others_owe"]);
  });

  it("R-FACT-13: a weekly rate for a monthly loan, a wrong date, or no consequence does not pass", () => {
    const at = (loan: Loan, factId: FactId): SessionState => {
      let state = createSession(loan, "hi", "s", FIXED_TS).state;
      while (state.facts[state.factIndex]?.factId !== factId) {
        const f = state.facts[state.factIndex]?.factId as FactId;
        state = step(state, answerFor(state, RIGHT[loan.id]?.[f] ?? "")).state;
      }
      return state;
    };
    const instalment = at(GOLD_LOAN, "instalment");
    expect(answerFor(instalment, "हर हफ्ते छियालीस सौ रुपये, दस तारीख को").grade.verdict).not.toBe("pass");
    expect(answerFor(instalment, "हर महीने छियालीस सौ रुपये, बीस तारीख को").grade.verdict).not.toBe("pass");
    const lose = at(GOLD_LOAN, "can_lose");
    expect(answerFor(lose, "गहने तो रखे हैं").grade.verdict).not.toBe("pass");
    const owe = at(BANK_LOAN, "others_owe");
    expect(answerFor(owe, "पता नहीं").grade.verdict).not.toBe("pass");
  });

  it("R-FACT-13: monthly lines speak of months and the due date, the seed loan's lines are unchanged", () => {
    expect(lineTextFor("hi", "explain.instalment", GOLD_LOAN)).toContain("महीने");
    expect(lineTextFor("hi", "explain.instalment", GOLD_LOAN)).toContain("दस तारीख");
    expect(lineTextFor("hi", "explain.instalment", GOLD_LOAN)).not.toContain("हफ्त");
    expect(lineTextFor("hi", "explain.instalment", SEED_LOAN)).toContain("हर हफ्ते");
    expect(lineTextFor("hi", "explain.instalment", SEED_LOAN)).toContain("मंगलवार");
  });

  it("R-FACT-13: Ask Samjha answers a clause question from the loan's own record", () => {
    expect(askRecord("मेरे गहनों का क्या होगा?", GOLD_LOAN, "hi").text).toContain("नीलाम");
    expect(askRecord("गारंटर कौन है?", BANK_LOAN, "hi").text).toContain("रमेश");
  });

  it("R-FACT-13: no check logic names a kind of loan", () => {
    const checkLogic = [
      ...readdirSync(HERE).filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts") && f !== "loan.ts" && f !== "fixtures.ts" && f !== "samples.ts"),
    ];
    const offenders: string[] = [];
    for (const file of checkLogic) {
      for (const [i, line] of readFileSync(join(HERE, file), "utf8").split("\n").entries()) {
        if (LOAN_TYPE_RE.test(line)) offenders.push(`${file}:${i + 1}: ${line.trim()}`);
      }
    }
    expect(offenders).toEqual([]);
  });
});

describe("R-FACT-14 the size of a check", () => {
  it("R-FACT-14: every loan asks the six-fact floor first and no more than ten facts", () => {
    for (const loan of Object.values(LOANS)) {
      const facts = checkFacts(loan);
      expect(facts.slice(0, FACT_ORDER.length)).toEqual([...FACT_ORDER]);
      expect(facts.length).toBeLessThanOrEqual(MAX_CHECK_FACTS);
      expect(loanProblem(loan)).toBeNull();
    }
  });

  it("R-FACT-14: the seed loan's check is the six facts exactly as before", () => {
    expect(checkFacts(SEED_LOAN)).toEqual([...FACT_ORDER]);
    expect(createSession(SEED_LOAN, "hi", "s", FIXED_TS).state.facts).toHaveLength(FACT_ORDER.length);
  });

  it("R-FACT-14: a loan that would ask more than ten facts is refused", () => {
    const clause = BANK_LOAN.clauses?.[0];
    const many = { ...BANK_LOAN, clauses: Array.from({ length: 5 }, () => clause).filter((c) => c !== undefined) };
    expect(() => checkFacts(many)).toThrow(Error);
  });
});
