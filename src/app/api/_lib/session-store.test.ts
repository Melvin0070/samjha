import { beforeEach, describe, expect, it } from "vitest";
import { appendTurn } from "@/core/ledger";
import { SEED_LOAN } from "@/core/loan";
import type { SessionState } from "@/core/types";
import {
  advance,
  isKnown,
  isStale,
  markReleased,
  registerSession,
  rememberTurn,
  replayOf,
  resetSessionsForTests,
} from "./session-store";

function state(id: string, turns = 0): SessionState {
  let ledger: SessionState["ledger"] = [];
  for (let n = 0; n < turns; n += 1) {
    ledger = appendTurn(ledger, {
      ts: "t", speaker: "borrower", lang: "hi", factId: null, textOrig: String(n), textEn: "", verdict: null,
    });
  }
  return {
    id, loan: SEED_LOAN, lang: "hi", status: "active", factIndex: 0, facts: [],
    pendingReadback: null, noiseStreak: 0, coachingFlags: [], reviewReason: null, ledger,
  };
}

describe("session store (R-REL-2 replay)", () => {
  beforeEach(resetSessionsForTests);

  it("rejects an older token after the session advanced", () => {
    const first = state("a");
    registerSession(first);
    const second = state("a", 1);
    expect(advance(first, second)).toBe(true);
    expect(isStale(first)).toBe(true);
    expect(advance(first, state("a", 2))).toBe(false);
    expect(isStale(second)).toBe(false);
  });

  it("treats unknown ids as not stale", () => {
    expect(isKnown("x")).toBe(false);
    expect(isStale(state("x", 1))).toBe(false);
  });

  it("releases once", () => {
    const s = state("r");
    registerSession(s);
    expect(markReleased(s)).toBe(true);
    expect(markReleased(s)).toBe(false);
  });

  it("evicts the oldest beyond the bound", () => {
    for (let n = 0; n < 5001; n += 1) {
      registerSession(state(`s${n}`));
    }
    expect(isKnown("s0")).toBe(false);
    expect(isKnown("s5000")).toBe(true);
  });

  it("R-FAIL-9: the last turn's response is given again for the same token and answer, and for no other", () => {
    const first = state("a");
    registerSession(first);
    const second = state("a", 1);
    advance(first, second);
    rememberTurn(first, "answer-1", { token: "second" });
    expect(isStale(first)).toBe(true);
    expect(replayOf(first, "answer-1")).toEqual({ token: "second" });
    expect(replayOf(first, "another answer")).toBeNull();
    expect(replayOf(second, "answer-1")).toBeNull();
    expect(replayOf(state("b"), "answer-1")).toBeNull();
    advance(second, state("a", 2));
    rememberTurn(second, "answer-2", { token: "third" });
    expect(replayOf(first, "answer-1")).toBeNull();
  });
});
