import { describe, expect, it } from "vitest";
import { answerFor, FIXED_TS } from "./fixtures";
import { SEED_LOAN } from "./loan";
import { sampleAnswers } from "./samples";
import { createSession, OFFICER_NOTE_REASON, reviseSigningLoan, sayItemText, step } from "./session";
import { signingSample } from "./signing-samples";
import { LANGS, type FactId, type Lang, type SessionState, type StepResult } from "./types";
import { loanCost, readCost, readWhatIf, readWhy, readWhyNot, understandingText, UNDERSTANDING_LINES } from "./understanding";

const RIGHT: Record<Lang, { why: string; cost: string; whatIf: string; whyNot: string; reason: string }> = {
  hi: { why: "फीस और बीमा पहले कट जाते हैं", cost: "छह हज़ार छह सौ चालीस", whatIf: "सौ रुपये", whyNot: "नहीं दूँगी, जुर्माना तो पचास ही है", reason: "घर में बच्चे छोटे हैं" },
  bho: { why: "फीस आ बीमा पहिले कट जाला", cost: "छव हज़ार छव सौ चालीस", whatIf: "सौ रुपया", whyNot: "ना देब, जुर्माना खाली पचास बा", reason: "घर में लइका छोट बा" },
  mai: { why: "फीस आ बीमा पहिने कटि जाइत अछि", cost: "छह हज़ार छह सय चालीस", whatIf: "सौ टाका", whyNot: "नहि देब, जुर्माना खाली पचास अछि", reason: "घरमे बच्चा छोट अछि" },
};

function typed(state: SessionState, text: string): StepResult {
  return step(state, { ...answerFor(state, text), channel: "typed" });
}

function said(result: StepResult): string {
  return result.say.map((item) => sayItemText(item, result.state)).join(" ");
}

function correct(fact: FactId, lang: Lang): string {
  const sample = sampleAnswers(fact, lang).find((s) => s.kind === "correct");
  if (!sample) throw new Error(`no sample ${fact}`);
  return sample.text;
}

/** Runs the check to the question after `upTo`, answering every earlier one rightly. */
function reach(lang: Lang, upTo: "why" | "cost" | "whatIf" | "whyNot" | "consent"): SessionState {
  let state = createSession(SEED_LOAN, lang, "u", FIXED_TS, "signing", true).state;
  const r = RIGHT[lang];
  const plan: [string, string][] = [
    ["cash", correct("cash_in_hand", lang)], ["why", r.why], ["instalment", correct("instalment", lang)],
    ["weeks", correct("weeks", lang)], ["total", correct("total", lang)], ["cost", r.cost],
    ["insurance", correct("insurance", lang)], ["whatIf", r.whatIf], ["whyNot", r.whyNot],
  ];
  for (const [name, text] of plan) {
    if (name === upTo) return state;
    state = typed(state, text).state;
  }
  return state;
}

describe("understanding questions in the signing check", () => {
  it("R-FACT-8, R-FACT-5: off by default, so the older signing check is unchanged", () => {
    const state = createSession(SEED_LOAN, "hi", "u", FIXED_TS, "signing").state;
    const after = typed(state, correct("cash_in_hand", "hi"));
    expect(after.state.factIndex).toBe(1);
    expect(after.state.signing?.probe).toBeUndefined();
  });

  for (const lang of LANGS) {
    it(`R-FACT-8, R-FACT-5, R-FACT-6: ${lang} asks why, cost, what-if and why-not, then the insurance reason, ungraded`, () => {
      let state = createSession(SEED_LOAN, lang, "u", FIXED_TS, "signing", true).state;
      let r = typed(state, correct("cash_in_hand", lang));
      expect(r.state.signing?.probe?.kind).toBe("why");
      expect(said(r)).toContain(understandingText(lang, SEED_LOAN, "why"));
      state = typed(r.state, RIGHT[lang].why).state;
      expect(state.factIndex).toBe(1);
      for (const fact of ["instalment", "weeks", "total"] as const) state = typed(state, correct(fact, lang)).state;
      expect(state.signing?.probe?.kind).toBe("cost");
      state = typed(state, RIGHT[lang].cost).state;
      r = typed(state, correct("insurance", lang));
      expect(said(r)).toContain(understandingText(lang, SEED_LOAN, "whatIf", 2));
      r = typed(r.state, RIGHT[lang].whatIf);
      expect(r.state.signing?.probe?.kind).toBe("why_not");
      r = typed(r.state, RIGHT[lang].whyNot);
      expect(r.state.signing?.phase).toBe("consent");
      r = typed(r.state, signingSample(lang, "consent").text);
      expect(r.state.status).toBe("active");
      expect(said(r)).toBe(understandingText(lang, SEED_LOAN, "insuranceWhyNot"));
      r = typed(r.state, RIGHT[lang].reason);
      expect(r.state.status).toBe("changed");
      expect(r.state.signing?.insuranceReason).toBe(RIGHT[lang].reason);
      expect(r.state.signing?.notShown ?? []).toEqual([]);
      // R-FACT-5: after the insurance is removed the new cost is told, not asked.
      const revised = reviseSigningLoan(r.state, FIXED_TS);
      expect(revised && said(revised)).toContain(understandingText(lang, revised?.state.loan ?? SEED_LOAN, "costAfter"));
      expect(loanCost(revised?.state.loan ?? SEED_LOAN)).toBe(6040);
    });
  }

  it("R-FACT-9: an echo, a bare yes and the right figure alone never count as a reason", () => {
    const state = reach("hi", "why");
    const echoed = typed(state, understandingText("hi", SEED_LOAN, "why"));
    expect(echoed.state.signing?.probe?.kind).toBe("why");
    expect(echoed.state.signing?.probe?.explained).toBe(0);
    const bare = typed(echoed.state, "हाँ");
    expect(bare.state.signing?.probe?.explained).toBe(1);
    const figure = typed(bare.state, "अड़तीस हज़ार छह सौ");
    expect(figure.state.signing?.probe?.explained).toBe(2);
  });

  it("R-FACT-10: the mistake picks the explanation, then a different case is asked", () => {
    const state = reach("hi", "why");
    const full = typed(state, "मुझे पूरे चालीस हज़ार मिलेंगे");
    expect(said(full)).toBe(`${understandingText("hi", SEED_LOAN, "whyFull")} ${understandingText("hi", SEED_LOAN, "whyCase")}`);
    const pay = typed(reach("hi", "whyNot"), "हाँ दे दूँगी");
    expect(said(pay)).toBe(`${understandingText("hi", SEED_LOAN, "whyNotPay")} ${understandingText("hi", SEED_LOAN, "whyNotCase")}`);
    const perWeek = typed(reach("hi", "whatIf"), "पचास रुपये");
    expect(said(perWeek)).toBe(`${understandingText("hi", SEED_LOAN, "whatIfPerWeek")} ${understandingText("hi", SEED_LOAN, "whatIf", 3)}`);
  });

  it("R-FACT-11: an unclear reason after two explanations is noted for a person and the check goes on", () => {
    let r = typed(reach("hi", "why"), "पता नहीं");
    r = typed(r.state, "पता नहीं");
    r = typed(r.state, "पता नहीं");
    expect(r.state.status).toBe("active");
    expect(r.state.factIndex).toBe(1);
    expect(r.state.signing?.notShown).toEqual(["why"]);
    expect(r.officerNote).toBe(OFFICER_NOTE_REASON);
    expect(r.state.facts[0]?.failures).toBe(0);
  });

  it("R-FACT-11, R-FACT-6: a wrong what-if figure is a miss and three misses go to the branch", () => {
    let r = typed(reach("hi", "whatIf"), "दो सौ रुपये");
    expect(r.state.facts[5]?.failures).toBe(1);
    r = typed(r.state, "पचास");
    r = typed(r.state, "पचास");
    expect(r.state.status).toBe("branch_review");
  });

  it("R-FACT-6: a different case has its own right figure", () => {
    const r = typed(typed(reach("hi", "whatIf"), "पचास").state, "डेढ़ सौ रुपये");
    expect(r.state.signing?.probe?.kind).toBe("why_not");
  });

  it("R-FACT-9: the readers are rules over her words", () => {
    expect(readWhy("फीस कटती है", SEED_LOAN, false)).toBe("shown");
    expect(readWhy("कुछ नहीं कटता", SEED_LOAN, false)).toBe("full_amount");
    expect(readWhyNot("नहीं", SEED_LOAN)).toBe("bare");
    expect(readWhyNot("पचास", SEED_LOAN)).toBe("figure_only");
    expect(readWhatIf("पचास सौ डेढ़ सौ", SEED_LOAN, 2)).toBe("wrong");
    expect(readCost("छह हज़ार छह सौ चालीस", SEED_LOAN)).toBe("shown");
  });

  it("R-FACT-8: every line exists in all three languages", () => {
    for (const lang of LANGS) for (const line of UNDERSTANDING_LINES) expect(understandingText(lang, SEED_LOAN, line).length).toBeGreaterThan(0);
  });
});

describe("what-if sample answers", () => {
  it("R-FACT-6: the officer's what-if samples are graded as their labels say", async () => {
    const { whatIfSamples } = await import("./samples");
    for (const lang of LANGS) {
      const [right, wrong] = whatIfSamples(lang);
      expect(readWhatIf(right?.text ?? "", SEED_LOAN, 2)).toBe("right");
      expect(readWhatIf(wrong?.text ?? "", SEED_LOAN, 2)).toBe("per_week");
    }
  });
});

describe("officer tray during the what-if", () => {
  it("R-FACT-6: the tray asks for the what-if answers only while the what-if is open", async () => {
    const { signingPhase } = await import("@/components/signing-view");
    const view = (state: SessionState) => ({ ...state, signing: state.signing }) as unknown as Parameters<typeof signingPhase>[0];
    expect(signingPhase(view(reach("hi", "whatIf")))).toBe("whatif");
    expect(signingPhase(view(reach("hi", "whyNot")))).toBeUndefined();
  });
});
