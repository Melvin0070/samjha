import { describe, expect, it } from "vitest";
import { answerFor } from "./fixtures";
import { combine, gradeDeterministic, rulesMeaning } from "./grader";
import { agree, earlySpeechFault, guardVerdict, lateMeaningVerdict, MAX_DISAMBIGUATIONS, speechFault } from "./guard";
import { SEED_LOAN } from "./loan";
import { createSession, OFFICER_NOTE_UNCLEAR, step } from "./session";
import type { FactId, GradeResult, SessionState } from "./types";

const TS = "2026-11-29T00:00:00.000Z";

function det(factId: FactId, transcript: string) {
  return gradeDeterministic(factId, transcript, SEED_LOAN);
}

function gradeOf(factId: FactId, transcript: string, pendingReadback: number | null = null): GradeResult {
  const d = det(factId, transcript);
  const progress = { factId, status: "pending" as const, failures: 0, conceptsPassed: [] };
  return combine(d, rulesMeaning(d, factId, SEED_LOAN), { progress, pendingReadback, durationSec: 2, loan: SEED_LOAN });
}

/** The verdict the session acts on for a primary reading and an optional second one. */
function guarded(factId: FactId, a: string, b: string | null, pendingReadback: number | null = null) {
  const agreement = agree(det(factId, a), b === null ? null : det(factId, b));
  return guardVerdict(gradeOf(factId, a, pendingReadback), agreement, { factId, pendingReadback }).verdict;
}

describe("agree", () => {
  it("R-GUARD-2: the same figure in different words and scripts agrees", () => {
    expect(agree(det("weeks", "बावन हफ्ता"), det("weeks", "52 hafte"))).toBe("agree");
  });

  it("R-GUARD-2: different figures disagree", () => {
    expect(agree(det("instalment", "मंगलवार आठ सौ सत्तर"), det("instalment", "मंगलवार आठ सौ सत्रह"))).toBe("disagree");
  });

  it("R-GUARD-2: two different wrong figures disagree; the same wrong figure agrees", () => {
    expect(agree(det("penalty", "हर छूटे हफ्ते पर ₹25"), det("penalty", "हर छूटे हफ्ते पर पच्चीस सौ रुपये"))).toBe("disagree");
    expect(agree(det("cash_in_hand", "पूरे 40,000 मिलेंगे"), det("cash_in_hand", "पूरे चालीस हज़ार मिलेंगे"))).toBe("agree");
    expect(guarded("penalty", "हर छूटे हफ्ते पर ₹25", "हर छूटे हफ्ते पर पच्चीस सौ रुपये")).toBe("disambiguate");
    expect(guarded("cash_in_hand", "पूरे 40,000 मिलेंगे", "पूरे चालीस हज़ार मिलेंगे")).toBe("fail");
  });

  it("R-GUARD-2: an incidental number in one reading is not a disagreement", () => {
    expect(agree(det("instalment", "एक हफ्ते में आठ सौ सत्तर, मंगलवार"), det("instalment", "आठ सौ सत्तर, मंगलवार"))).toBe("agree");
  });

  it("R-GUARD-2: a different weekday is a disagreement even when the figure matches", () => {
    expect(agree(det("instalment", "मंगलवार आठ सौ सत्तर"), det("instalment", "बुधवार आठ सौ सत्तर"))).toBe("disagree");
  });

  it("R-GUARD-4: one reading cannot corroborate itself", () => {
    expect(agree(det("weeks", "बावन"), null)).toBe("single");
  });
});

describe("guardVerdict", () => {
  it("R-GUARD-2: an agreed correct figure passes", () => {
    expect(guarded("weeks", "बावन हफ्ता", "52 हफ्ते")).toBe("pass");
  });

  it("R-GUARD-2: an agreed wrong figure is an honest failure", () => {
    expect(guarded("weeks", "पचास हफ्ता", "50 हफ्ते")).toBe("fail");
  });

  it("R-GUARD-3: a disagreement asks again, whichever reading was right", () => {
    expect(guarded("weeks", "बावन हफ्ता", "पचास हफ्ता")).toBe("disambiguate");
    expect(guarded("weeks", "पचास हफ्ता", "बावन हफ्ता")).toBe("disambiguate");
  });

  it("R-GUARD-3: a figure in reply to a read-back is still cross-checked", () => {
    expect(guarded("instalment", "नहीं आठ सौ सत्तर मंगलवार", "नहीं आठ सौ साठ मंगलवार", 860)).toBe("disambiguate");
  });

  it("R-GUARD-4: a pass on one recogniser is read back first", () => {
    expect(guarded("weeks", "बावन हफ्ता", null)).toBe("readback");
  });

  it("R-GUARD-4: half a fact on one recogniser is read back too, so the figure never slips through in two steps", () => {
    expect(guarded("instalment", "आठ सौ सत्तर रुपये", null)).toBe("readback");
  });

  it("R-GUARD-4: her yes to a read-back is not read back again", () => {
    expect(guarded("weeks", "हाँ", null, 52)).toBe("pass");
  });

  it("R-GRADE-6: the insurance fact has no figure to corroborate", () => {
    expect(guarded("insurance", "हम ना रहब त लोन माफ हो जाई", null)).toBe(gradeOf("insurance", "हम ना रहब त लोन माफ हो जाई").verdict);
  });

  it("R-GRADE-7: a bare yes still fails under the guard", () => {
    expect(guarded("weeks", "हाँ", "हाँ")).toBe("fail");
  });
});

describe("lateMeaningVerdict", () => {
  it("R-FAIL-10: a fail the rules gave while the meaning check was late is asked again, not counted", () => {
    const failed = gradeOf("insurance", "बीमा से कुछ अच्छा होगा");
    expect(failed.verdict).toBe("fail");
    expect(lateMeaningVerdict(failed).verdict).toBe("disambiguate");
  });

  it("R-FAIL-10: what the rules can pass on their own stands", () => {
    const passed = gradeOf("insurance", "हम ना रहब त लोन माफ हो जाई");
    expect(passed.verdict).toBe("pass");
    expect(lateMeaningVerdict(passed)).toEqual({ verdict: "pass", reason: null });
  });
});

describe("session under the guard", () => {
  function atInstalment(): SessionState {
    const { state } = createSession(SEED_LOAN, "hi", "s1", TS);
    return step(state, answerFor(state, "हाथ में अड़तीस हज़ार छह सौ आएगा")).state;
  }

  it("R-GUARD-3: an unclear answer is not a failure, and the question names no figure", () => {
    const state = atInstalment();
    const event = answerFor(state, "हर मंगलवार आठ सौ सत्तर रुपये");
    const out = step(state, {
      ...event,
      grade: { ...event.grade, verdict: "disambiguate" },
      sources: [
        { provider: "a", text: "हर मंगलवार आठ सौ सत्तर रुपये" },
        { provider: "b", text: "हर मंगलवार आठ सौ सत्रह रुपये" },
      ],
    });
    expect(out.say).toEqual([{ kind: "fixed", lineId: "say_again" }]);
    expect(out.state.facts[1]?.failures).toBe(0);
    expect(out.state.ledger.findLast((t) => t.speaker === "borrower")?.sources).toHaveLength(2);
    const spoken = out.state.ledger.at(-1)?.textOrig ?? "";
    expect(speechFault(spoken, [{ text: spoken, freedom: "verbatim" }])).toBeNull();
    expect(spoken).not.toMatch(/सत्तर|सत्रह|870|817/u);
  });

  it("R-GUARD-3: repeated disagreement tells the officer, and still never passes or fails her", () => {
    let state = atInstalment();
    let note: string | null = null;
    for (let i = 0; i <= MAX_DISAMBIGUATIONS; i += 1) {
      const event = answerFor(state, "हर मंगलवार आठ सौ सत्तर रुपये");
      const out = step(state, { ...event, grade: { ...event.grade, verdict: "disambiguate" } });
      state = out.state;
      note = out.officerNote;
    }
    expect(note).toBe(OFFICER_NOTE_UNCLEAR);
    expect(state.facts[1]?.status).toBe("pending");
    expect(state.facts[1]?.failures).toBe(0);
  });

  it("R-REL-4: one answer that is not her voice marks the session and the turn", () => {
    const { state } = createSession(SEED_LOAN, "hi", "s2", TS);
    const event = answerFor(state, "हाथ में अड़तीस हज़ार छह सौ आएगा");
    expect(step(state, event).state.demo).toBe(false);
    const sampled = step(state, { ...event, channel: "sample" });
    expect(sampled.state.demo).toBe(true);
    expect(sampled.state.ledger.findLast((t) => t.speaker === "borrower")?.channel).toBe("sample");
    const next = step(sampled.state, answerFor(sampled.state, "हर मंगलवार आठ सौ सत्तर"));
    expect(next.state.demo).toBe(true);
  });
});

describe("speechFault", () => {
  const line = { text: "हर मंगलवार आठ सौ सत्तर रुपये भरने हैं।", freedom: "verbatim" as const };
  const free = { text: line.text, freedom: "rephrase" as const };

  it("R-GUARD-6: the line as written stands, with the figure as a numeral or in words", () => {
    expect(speechFault("हर मंगलवार आठ सौ सत्तर रुपये भरने हैं।", [line])).toBeNull();
    expect(speechFault("हर मंगलवार 870 रुपये भरने हैं", [line])).toBeNull();
  });

  it("R-GUARD-5: a figure it was not given is a fault, even another figure of the same loan", () => {
    expect(speechFault("हर मंगलवार आठ सौ सत्रह रुपये भरने हैं।", [line])).toContain("817");
    expect(speechFault("हर मंगलवार आठ सौ सत्तर रुपये, कुल चालीस हज़ार", [line])).toContain("40000");
  });

  it("R-GUARD-6: dropping the figure is a fault", () => {
    expect(speechFault("हर मंगलवार रुपये भरने हैं।", [line])).toContain("left out");
  });

  it("R-GUARD-6: a different weekday is a fault, verbatim or rephrased", () => {
    expect(speechFault("हर बुधवार आठ सौ सत्तर रुपये भरने हैं।", [line])).toContain("wed");
    expect(speechFault("बुध के दिन आठ सौ सत्तर देने होंगे", [free])).toContain("wed");
  });

  it("R-GUARD-6: unrelated speech in place of a verbatim line is a fault", () => {
    const ask = { text: "अपने शब्दों में बताइए, कितने हफ्ते भरना है?", freedom: "verbatim" as const };
    expect(speechFault("बिल्कुल सही, आज बाज़ार में बहुत भीड़ है।", [ask])).toContain("strayed");
  });

  it("R-GUARD-6: a line padded with the model's own words is a fault", () => {
    const padded = `${line.text} और हाँ, आप बहुत अच्छा कर रही हैं, घबराइए मत, सब ठीक हो जाएगा, बस ध्यान से सुनिए और आराम से बताइए`;
    expect(speechFault(padded, [line])).toContain("added");
  });

  it("R-GUARD-6: in a turn with a rephrased line, the line to be said as written must still be there", () => {
    const ask = { text: "अपने शब्दों में बताइए, हर हफ्ते कितना भरना है?", freedom: "verbatim" as const };
    expect(speechFault("मंगल के दिन आठ सौ सत्तर देने होंगे। अपने शब्दों में बताइए, हर हफ्ते कितना भरना है?", [free, ask])).toBeNull();
    expect(speechFault("मंगल के दिन आठ सौ सत्तर देने होंगे। आज बाज़ार में बहुत भीड़ है।", [free, ask])).toContain("strayed");
  });

  it("R-GUARD-6: a rephrased line may not run far past its length, whatever figures it carries", () => {
    const padded = "मंगल के दिन आठ सौ सत्तर देने होंगे, और सुनिए, आज बाज़ार में बहुत भीड़ है, कल ही पूरा पैसा आपके खाते में आ जाएगा, किसी को कुछ बताने की ज़रूरत नहीं है";
    expect(speechFault(padded, [free])).toContain("added");
  });

  it("R-GUARD-6: a short line with its figure written as a numeral still counts as said", () => {
    const readback = { text: "आपने आठ सौ सत्तर कहा?", freedom: "verbatim" as const };
    expect(speechFault("आपने 870 कहा?", [readback])).toBeNull();
  });

  it("R-GUARD-6: a rephrased line is held to its figures and weekday only", () => {
    expect(speechFault("मंगल के दिन आपको आठ सौ सत्तर देने होंगे", [free])).toBeNull();
    expect(speechFault("मंगल के दिन आपको पैसे देने होंगे", [free])).toContain("left out");
  });
});

describe("earlySpeechFault", () => {
  const line = { text: "कुल पैंतालीस हज़ार दो सौ चालीस रुपये मंगलवार तक लौटाने हैं।", freedom: "verbatim" as const };

  it("R-GUARD-7: every prefix of the line as written stands, however the words are split", () => {
    for (let end = 1; end <= line.text.length; end += 1) {
      expect(earlySpeechFault(line.text.slice(0, end), [line])).toBeNull();
    }
  });

  it("R-GUARD-7: a figure still being said is not judged", () => {
    expect(earlySpeechFault("कुल पैंतालीस हज़ार ", [line])).toBeNull();
    expect(earlySpeechFault("कुल पैंतालीस हज़ार दो सौ", [line])).toBeNull();
  });

  it("R-GUARD-7: a figure it was not given is a fault as soon as a word follows it", () => {
    expect(earlySpeechFault("कुल पैंतालीस हज़ार रुपये", [line])).toBeNull();
    expect(earlySpeechFault("कुल पैंतालीस हज़ार रुपये लौ", [line])).toContain("45000");
    expect(earlySpeechFault("कुल 45,000 रुपये लौटाने", [line])).toContain("45000");
  });

  it("R-GUARD-7: a weekday it was not given is a fault mid-speech", () => {
    expect(earlySpeechFault("कुल पैंतालीस हज़ार दो सौ चालीस रुपये बुधवार तक लौ", [line])).toContain("wed");
  });

  it("R-GUARD-7: a dropped figure is left to the check on the whole speech", () => {
    expect(earlySpeechFault("कुल रुपये मंगलवार तक लौटाने हैं। ", [line])).toBeNull();
    expect(speechFault("कुल रुपये मंगलवार तक लौटाने हैं।", [line])).toContain("left out");
  });
});
