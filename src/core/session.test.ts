import { describe, expect, it } from "vitest";
import { MAX_DISAMBIGUATIONS } from "./guard";
import { answerFor, FIXED_TS } from "./fixtures";
import { verifyLedger } from "./ledger";
import { SECOND_LOAN, SEED_LOAN } from "./loan";
import { sampleAnswers } from "./samples";
import { lineText } from "./script";
import {
  createSession,
  MAX_LEDGER_TURNS,
  NOISE_ALERT_STREAK,
  OFFICER_NOTE_BRANCH_REVIEW,
  OFFICER_NOTE_MOVE_AWAY,
  sayItemText,
  step,
} from "./session";
import { FACT_ORDER, type FactId, type Lang, type SessionState } from "./types";

const SILENCES_PER_PASS = 8;

function start(lang: Lang = "bho"): SessionState {
  return createSession(SEED_LOAN, lang, "s1", FIXED_TS).state;
}

function correct(factId: FactId, lang: Lang): string {
  return sampleAnswers(factId, lang).find((s) => s.kind === "correct")?.text ?? "";
}

function say(state: SessionState, text: string, opts?: Parameters<typeof answerFor>[2]) {
  return step(state, answerFor(state, text, opts));
}

/** Pass facts up to (not including) `upTo`. */
function advanceTo(upTo: number, lang: Lang = "bho"): SessionState {
  let state = start(lang);
  for (const factId of FACT_ORDER.slice(0, upTo)) {
    state = say(state, correct(factId, lang)).state;
  }
  return state;
}

describe("R-VOICE-2 / R-VOICE-3 session start", () => {
  it("R-VOICE-2: greets, then explains and asks the first fact", () => {
    const r = createSession(SEED_LOAN, "bho", "s1", FIXED_TS);
    expect(r.say).toEqual([
      { kind: "fixed", lineId: "greeting" },
      { kind: "fixed", lineId: "explain.cash_in_hand" },
      { kind: "fixed", lineId: "ask.cash_in_hand" },
    ]);
    expect(r.state.ledger.map((t) => t.textOrig)).toEqual([
      lineText("bho", "greeting"),
      lineText("bho", "explain.cash_in_hand"),
      lineText("bho", "ask.cash_in_hand"),
    ]);
    expect(verifyLedger(r.state.ledger)).toBe(true);
  });
});

describe("R-VOICE-6 happy path", () => {
  it.each(["hi", "bho", "mai"] as Lang[])("R-VOICE-6: all six facts pass to 'passed' in %s", (lang) => {
    let state = start(lang);
    let last = step(state, answerFor(state, correct("cash_in_hand", lang)));
    for (const factId of FACT_ORDER.slice(1)) {
      state = last.state;
      expect(last.say.at(-1)).toEqual({ kind: "fixed", lineId: `ask.${factId}` });
      last = say(state, correct(factId, lang));
    }
    expect(last.state.status).toBe("passed");
    expect(last.say).toEqual([
      { kind: "fixed", lineId: "pass" },
      { kind: "fixed", lineId: "all_passed" },
    ]);
    expect(last.state.facts.every((f) => f.status === "passed")).toBe(true);
    expect(verifyLedger(last.state.ledger)).toBe(true);
    const borrower = last.state.ledger.filter((t) => t.speaker === "borrower");
    expect(borrower.map((t) => t.verdict)).toEqual(FACT_ORDER.map(() => "pass"));
  });

  it("R-REC-1: the pass line is logged under the fact that passed, the next fact's lines under it", () => {
    const state = start("hi");
    const r = say(state, correct("cash_in_hand", "hi"));
    const added = r.state.ledger.slice(state.ledger.length);
    expect(added.map((t) => [t.speaker, t.factId])).toEqual([
      ["borrower", "cash_in_hand"],
      ["samjha", "cash_in_hand"],
      ["samjha", "instalment"],
      ["samjha", "instalment"],
    ]);
    expect(added[1]?.textOrig).toBe(lineText("hi", "pass"));
    expect(verifyLedger(r.state.ledger)).toBe(true);
  });

  it("R-REL-1: cannot reach 'passed' with fewer than 6/6 (acceptance test 4)", () => {
    for (let n = 0; n < FACT_ORDER.length; n++) {
      const state = advanceTo(n);
      expect(state.status).toBe("active");
      expect(state.facts.filter((f) => f.status === "passed")).toHaveLength(n);
    }
    let state = advanceTo(FACT_ORDER.length - 1);
    for (let i = 0; i < 10; i++) {
      state = say(state, "हाँ").state;
    }
    expect(state.status).not.toBe("passed");
  });
});

describe("R-FAIL-1 wrong answer (acceptance test 2)", () => {
  it("R-FAIL-1: आठ सौ counts a failure and gets a new explanation each time", () => {
    const state = advanceTo(1);
    const first = say(state, "आठ सौ");
    expect(first.state.facts[1]?.failures).toBe(1);
    expect(first.say).toEqual([{ kind: "reexplain", factId: "instalment", attempt: 1, owed: ["amount", "day"] }]);
    const second = say(first.state, "आठ सौ");
    expect(second.say[0]).toMatchObject({ kind: "reexplain", attempt: 2 });
    const [a, b] = [first.say[0], second.say[0]];
    if (!(a && b)) {
      throw new Error("expected re-explanations");
    }
    expect(sayItemText(a, first.state)).not.toBe(sayItemText(b, second.state));
    expect(first.state.ledger.at(-1)?.textOrig).toBe(sayItemText(a, first.state));
  });

  it("R-FAIL-1: the weekly figure still passes after a re-explanation", () => {
    const failed = say(advanceTo(1), "पता नहीं").state;
    const r = say(failed, "आठ सौ सत्तर, मंगल के");
    expect(r.state.facts[1]?.status).toBe("passed");
  });
});

describe("R-FAIL-6 branch review", () => {
  it("R-FAIL-6: three counted failures stop the session", () => {
    let state = advanceTo(2);
    let r = say(state, "पचास हफ्ता");
    r = say(r.state, "पता ना");
    state = r.state;
    r = say(state, "हाँ");
    expect(r.state.status).toBe("branch_review");
    expect(r.state.facts[2]?.status).toBe("failed");
    expect(r.state.reviewReason).toContain("weeks");
    expect(r.officerNote).toBe(OFFICER_NOTE_BRANCH_REVIEW);
    expect(r.say).toEqual([{ kind: "fixed", lineId: "branch_review" }]);
  });

  it("R-REL-3: a session under review ignores further answers", () => {
    let state = advanceTo(0);
    for (let i = 0; i < 3; i++) {
      state = say(state, "पता नहीं").state;
    }
    const r = step(state, answerFor(state, correct("cash_in_hand", "bho")));
    expect(r.state).toBe(state);
    expect(r.say).toEqual([]);
  });
});

describe("R-FAIL-4 coaching (acceptance test 3)", () => {
  it("R-FAIL-4: a coached attempt is voided, flagged and not counted", () => {
    const state = advanceTo(1);
    const r = say(state, correct("instalment", "bho"), { coaching: "Second speaker said 870 first" });
    expect(r.state.facts[1]?.status).toBe("pending");
    expect(r.state.facts[1]?.failures).toBe(0);
    expect(r.state.coachingFlags).toEqual([
      { seq: expect.any(Number), factId: "instalment", evidence: "Second speaker said 870 first" },
    ]);
    const flagged = r.state.ledger[r.state.coachingFlags[0]?.seq ?? -1];
    expect(flagged).toMatchObject({ speaker: "borrower", verdict: "void" });
    expect(r.say).toEqual([
      { kind: "fixed", lineId: "only_you" },
      { kind: "fixed", lineId: "ask.instalment" },
    ]);
  });

  it("R-FAIL-4: prompting words in the transcript void even without a detector", () => {
    const state = advanceTo(1);
    const r = say(state, sampleAnswers("instalment", "bho").find((s) => s.kind === "coached")?.text ?? "");
    expect(r.state.coachingFlags).toHaveLength(1);
    expect(r.state.facts[1]?.failures).toBe(0);
  });

  it("R-FAIL-4: flags survive later passes", () => {
    const state = advanceTo(1);
    const voided = say(state, "870 मंगल", { coaching: "two voices" }).state;
    const passed = say(voided, "870 मंगल").state;
    expect(passed.coachingFlags).toHaveLength(1);
    expect(passed.facts[1]?.status).toBe("passed");
  });
});

describe("R-FAIL-2 noise", () => {
  it("R-FAIL-2: silence asks her to speak up, alternating, and alerts after three", () => {
    let state = start();
    const lines: string[] = [];
    let note: string | null = null;
    for (let i = 0; i < 3; i++) {
      const r = say(state, "");
      state = r.state;
      note = r.officerNote;
      lines.push(r.say[0]?.kind === "fixed" ? r.say[0].lineId : "");
    }
    expect(lines).toEqual(["speak_up", "come_closer", "speak_up"]);
    expect(note).toBe(OFFICER_NOTE_MOVE_AWAY);
    expect(state.noiseStreak).toBe(3);
    expect(state.facts[0]?.failures).toBe(0);
  });

  it("R-FAIL-11: a check that never ends goes to branch review instead of running on", () => {
    let state = start();
    let turns = 0;
    let note: string | null = null;
    while (state.status === "active" && turns < MAX_LEDGER_TURNS) {
      // Under the R-FAIL-14 bound on each fact, so only the turn cap can stop it.
      const fact = state.facts[state.factIndex];
      const passNow = turns % SILENCES_PER_PASS === SILENCES_PER_PASS - 1 && fact !== undefined;
      const r = passNow ? say(state, correct(fact.factId, "bho")) : say(state, "", { durationSec: 0 });
      state = r.state;
      note = r.officerNote;
      turns += 1;
    }
    expect(state.status).toBe("branch_review");
    expect(state.reviewReason).toContain("No result");
    expect(note).toBe(OFFICER_NOTE_BRANCH_REVIEW);
    expect(state.ledger.length).toBeLessThanOrEqual(MAX_LEDGER_TURNS + 2);
    expect(state.facts.every((f) => f.failures === 0)).toBe(true);
  });

  it("R-FAIL-14: eight uncounted attempts on one fact of the six-term check send it to review", () => {
    let state = start();
    for (let attempt = 0; attempt < 7; attempt++) {
      state = say(state, "", { durationSec: 0 }).state;
      expect(state.status).toBe("active");
    }
    const last = say(state, "", { durationSec: 0 });
    expect(last.state.status).toBe("branch_review");
    expect(last.state.reviewReason).toMatch(/no usable answer/i);
    expect(last.officerNote).toBe(OFFICER_NOTE_BRANCH_REVIEW);
    expect(last.state.facts[0]?.failures).toBe(0);
  });

  it("R-FAIL-11: an ordinary check with every fact failed once and passed finishes well inside the limit", () => {
    let state = start();
    for (const factId of FACT_ORDER) {
      state = say(state, "पता नहीं").state;
      state = say(state, correct(factId, "bho")).state;
    }
    expect(state.status).toBe("passed");
    expect(state.ledger.length).toBeLessThan(MAX_LEDGER_TURNS);
  });

  it("R-FAIL-2: a real answer resets the noise streak", () => {
    const noisy = say(start(), "अदाना", { durationSec: 0.3 }).state;
    const r = say(noisy, "पता नहीं");
    expect(r.state.noiseStreak).toBe(0);
  });
});

describe("R-FAIL-3 read-back in the session", () => {
  it("R-FAIL-3: reads back, then haan passes", () => {
    const state = advanceTo(5);
    const rb = say(state, "पचास रुपया", { confidence: 0.5 });
    expect(rb.say).toEqual([{ kind: "readback", value: 50 }]);
    expect(rb.state.pendingReadback).toBe(50);
    const r = say(rb.state, "हाँ");
    expect(r.state.status).toBe("passed");
    expect(r.state.pendingReadback).toBeNull();
  });

  it("R-FAIL-3: bare nahi after a read-back is a failure", () => {
    const rb = say(advanceTo(5), "पचास रुपया", { confidence: 0.5 }).state;
    const r = say(rb, "नहीं");
    expect(r.state.facts[5]?.failures).toBe(1);
    expect(r.state.pendingReadback).toBeNull();
  });
});

describe("R-GRADE-5 partial in the session", () => {
  it("R-GRADE-5: keeps the amount and asks only for the day", () => {
    const r = say(advanceTo(1), "आठ सौ सत्तर");
    expect(r.state.facts[1]?.conceptsPassed).toEqual(["amount"]);
    expect(r.state.facts[1]?.failures).toBe(0);
    expect(r.say).toEqual([{ kind: "fixed", lineId: "ask_half.instalment.day" }]);
    const done = say(r.state, "मंगल के");
    expect(done.state.facts[1]?.status).toBe("passed");
  });

  it("R-GRADE-5: a wrong day after a partial re-explains only the day", () => {
    const partial = say(advanceTo(1), "आठ सौ सत्तर").state;
    const r = say(partial, "बुध के");
    expect(r.say).toEqual([{ kind: "reexplain", factId: "instalment", attempt: 1, owed: ["day"] }]);
  });

  it("R-GRADE-5: a day she takes back is owed again, so the amount alone cannot pass", () => {
    const dayKept = say(advanceTo(1), "हर मंगल").state;
    expect(dayKept.facts[1]?.conceptsPassed).toEqual(["day"]);
    const takenBack = say(dayKept, "सुक के");
    expect(takenBack.state.facts[1]?.conceptsPassed).toEqual([]);
    const amountOnly = say(takenBack.state, "आठ सौ सत्तर");
    expect(amountOnly.state.facts[1]?.status).toBe("pending");
  });

  it("R-GRADE-5: the total or principal named as such beside the day does not take the amount back", () => {
    const amountKept = say(advanceTo(1), "आठ सौ सत्तर").state;
    expect(say(amountKept, "हर मंगल, कुल पैंतालीस हज़ार दू सौ चालीस होई").state.facts[1]?.status).toBe("passed");
    expect(say(amountKept, "मंगल के, चालीस हज़ार के लोन के").state.facts[1]?.status).toBe("passed");
  });

  it("R-GRADE-5: an amount she takes back is re-explained with the day", () => {
    const amountKept = say(advanceTo(1), "आठ सौ सत्तर").state;
    const r = say(amountKept, "नौ सौ रुपया");
    expect(r.state.facts[1]?.conceptsPassed).toEqual([]);
    expect(r.say[0]).toMatchObject({ kind: "reexplain", owed: expect.arrayContaining(["amount", "day"]) });
  });

  it("R-GRADE-5: another of the loan's figures in place of the kept amount takes it back", () => {
    const amountKept = say(advanceTo(1), "आठ सौ सत्तर").state;
    const r = say(amountKept, "हर मंगल पैंतालीस हज़ार दू सौ चालीस");
    expect(r.state.facts[1]?.status).toBe("pending");
    expect(r.state.facts[1]?.failures).toBe(1);
  });
});

describe("R-FAIL-5 mid-flow question", () => {
  it("R-FAIL-5: answers from the record and returns to the same fact", () => {
    const state = advanceTo(1);
    const r = say(state, "agent paanch sau extra maang raha hai, sahi hai?");
    expect(r.say[0]).toEqual({
      kind: "dynamic",
      text: "ना। राउर किस्त आठ सौ सत्तर बा, देर भइला पर खाली पचास। ऊपर से कुछ जनि दीं।",
    });
    expect(r.say.slice(1)).toEqual([
      { kind: "fixed", lineId: "ask_again" },
      { kind: "fixed", lineId: "ask.instalment" },
    ]);
    expect(r.state.factIndex).toBe(1);
    expect(r.state.facts[1]?.failures).toBe(0);
    expect(r.state.ledger.at(-3)?.textEn).toContain("Do not pay anything extra");
  });
});

describe("R-REC-1 purity and logging", () => {
  it("R-REC-1: step never mutates its input and logs every turn", () => {
    const state = advanceTo(1);
    const snapshot = JSON.stringify(state);
    const r = say(state, "आठ सौ");
    expect(JSON.stringify(state)).toBe(snapshot);
    expect(r.state.ledger.length).toBe(state.ledger.length + 1 + r.say.length);
    expect(r.state.ledger[state.ledger.length]).toMatchObject({ speaker: "borrower", verdict: "fail", factId: "instalment" });
    expect(verifyLedger(r.state.ledger)).toBe(true);
  });

  it("R-FAIL-7: a grade for another fact is rejected", () => {
    const state = start();
    const event = answerFor(advanceTo(1), "870 मंगल");
    expect(() => step(state, event)).toThrow(Error);
  });
});

describe("R-GRADE-2 echo in the session", () => {
  it("R-GRADE-2: echoing the explain line asks for her own words and is not counted", () => {
    const state = advanceTo(1);
    const r = say(state, lineText("bho", "explain.instalment"));
    expect(r.say).toEqual([
      { kind: "fixed", lineId: "own_words" },
      { kind: "fixed", lineId: "ask.instalment" },
    ]);
    expect(r.state.facts[1]?.failures).toBe(0);
    expect(r.state.ledger[state.ledger.length]).toMatchObject({ speaker: "borrower", verdict: "noise" });
  });
});

describe("review findings: read-back and counters", () => {
  /** A read-back of her own correct figure, pending on the first fact. */
  function withReadback(): SessionState {
    const r = say(start("hi"), "अड़तीस हज़ार छह सौ", { confidence: 0.5 });
    expect(r.state.pendingReadback).toBe(38_600);
    return r.state;
  }

  function disagree(state: SessionState): ReturnType<typeof step> {
    const event = answerFor(state, "हाँ");
    return step(state, { ...event, grade: { ...event.grade, verdict: "disambiguate" } });
  }

  it("R-FAIL-3: her 'हाँ' straight after the read-back confirms her own figure", () => {
    expect(say(withReadback(), "हाँ").state.facts[0]?.status).toBe("passed");
  });

  it("R-GRADE-7: after a question in between, a bare 'ठीक है' no longer confirms the old read-back", () => {
    const asked = say(withReadback(), "बीमा क्या है?").state;
    expect(asked.pendingReadback).toBeNull();
    const after = say(asked, "ठीक है").state;
    expect(after.facts[0]?.status).toBe("pending");
  });

  it("R-GRADE-7: a voided attempt also drops the read-back", () => {
    const voided = say(withReadback(), "bolo 38600", { coaching: "prompting word" }).state;
    expect(voided.pendingReadback).toBeNull();
  });

  it("R-FAIL-3: when the recognisers disagree on her 'हाँ', saying it again still confirms", () => {
    const again = disagree(withReadback()).state;
    expect(again.pendingReadback).toBe(38_600);
    expect(say(again, "हाँ").state.facts[0]?.status).toBe("passed");
  });

  it("R-GUARD-3: the officer is told only about disagreements in a row", () => {
    let state = start("hi");
    let note: string | null = null;
    for (let i = 0; i <= MAX_DISAMBIGUATIONS + 1; i += 1) {
      const out = disagree(state);
      state = say(out.state, "पता नहीं कुछ", { durationSec: 0 }).state;
      note = out.officerNote;
    }
    expect(note).toBeNull();
  });

  it("R-FAIL-2: the phone hearing Samjha's own line again and again tells the officer to move her", () => {
    let state = start("hi");
    let note: string | null = null;
    const line = state.ledger.findLast((t) => t.speaker === "samjha" && t.textOrig.length > 40)?.textOrig ?? "";
    for (let i = 0; i < NOISE_ALERT_STREAK; i += 1) {
      const r = say(state, line);
      state = r.state;
      note = r.officerNote;
    }
    expect(state.facts[0]?.failures).toBe(0);
    expect(note).toBe(OFFICER_NOTE_MOVE_AWAY);
  });
});

describe("a second loan", () => {
  const ANSWERS = [
    "चौबीस हज़ार एक सौ मिलेगा",
    "पाँच सौ साठ रुपये शुक्रवार को",
    "पचास हफ्ते",
    "अट्ठाईस हज़ार लौटाने हैं",
    "मर गई तो लोन माफ हो जाएगा",
    "तीस रुपये",
  ];

  it("R-VOICE-3: the same check runs on a loan with different figures, weeks and day", () => {
    let state = createSession(SECOND_LOAN, "hi", "second", FIXED_TS).state;
    const spoken = state.ledger.map((t) => t.textOrig).join(" ");
    expect(spoken).toContain("चौबीस हज़ार एक सौ");
    expect(spoken).not.toContain("अड़तीस");
    for (const answer of ANSWERS) {
      state = say(state, answer).state;
    }
    expect(state.status).toBe("passed");
    expect(state.facts.every((f) => f.failures === 0)).toBe(true);
  });

  it("R-GRADE-3: the first loan's figures do not pass the second loan", () => {
    const state = createSession(SECOND_LOAN, "hi", "second", FIXED_TS).state;
    const r = say(state, "अड़तीस हज़ार छह सौ मिलेगा");
    expect(r.state.facts[0]?.status).toBe("pending");
    expect(r.state.facts[0]?.failures).toBe(1);
  });
});

describe("a figure given as a guess", () => {
  it("R-FAIL-3: the day she said plainly beside a guessed amount is kept, so her 'हाँ' completes the fact", () => {
    const atInstalment = advanceTo(1, "hi");
    const guessed = say(atInstalment, "आठ सौ सत्तर मंगलवार को शायद");
    expect(guessed.say).toEqual([{ kind: "readback", value: 870 }]);
    expect(guessed.state.facts[1]?.conceptsPassed).toEqual(["day"]);
    const confirmed = say(guessed.state, "हाँ").state;
    expect(confirmed.facts[1]?.status).toBe("passed");
  });

  it("R-FAIL-3: a guessed amount with no day is read back, and the day is still asked afterwards", () => {
    const guessed = say(advanceTo(1, "hi"), "आठ सौ सत्तर शायद");
    expect(guessed.say).toEqual([{ kind: "readback", value: 870 }]);
    expect(guessed.state.facts[1]?.conceptsPassed).toEqual([]);
    const confirmed = say(guessed.state, "हाँ").state;
    expect(confirmed.facts[1]?.status).toBe("pending");
    expect(say(confirmed, "मंगलवार को").state.facts[1]?.status).toBe("passed");
  });

  it("R-FAIL-3: a guess beside the principal reads back her own figure, not the other one", () => {
    const guessed = say(start("hi"), "चालीस हज़ार में से शायद अड़तीस हज़ार छह सौ मिलेगा");
    expect(guessed.say).toEqual([{ kind: "readback", value: 38_600 }]);
    expect(say(guessed.state, "हाँ").state.facts[0]?.status).toBe("passed");
  });

  it("R-FAIL-3: saying no to the read-back of a guess is a failure, as for any read-back", () => {
    const guessed = say(start("hi"), "शायद अड़तीस हज़ार छह सौ");
    const refused = say(guessed.state, "नहीं").state;
    expect(refused.facts[0]?.failures).toBe(1);
  });
});

describe("R-TEL-5 an answer on a call is her recorded voice", () => {
  it("R-TEL-5: records the channel as phone and does not make the session a demonstration", () => {
    const state = start("hi");
    const next = step(state, { ...answerFor(state, correct("cash_in_hand", "hi")), channel: "phone" }).state;
    expect(next.demo).not.toBe(true);
    expect(next.ledger.find((turn) => turn.speaker === "borrower")?.channel).toBe("phone");
    expect(verifyLedger(next.ledger)).toBe(true);
  });

  it("R-TEL-5: a sample answer on the same session still makes it a demonstration", () => {
    const state = start("hi");
    const onCall = step(state, { ...answerFor(state, correct("cash_in_hand", "hi")), channel: "phone" }).state;
    const next = step(onCall, { ...answerFor(onCall, correct("instalment", "hi")), channel: "sample" }).state;
    expect(next.demo).toBe(true);
  });
});
