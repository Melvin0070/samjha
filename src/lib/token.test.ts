import { describe, expect, it } from "vitest";
import { SEED_LOAN } from "@/core/loan";
import type { SessionState } from "@/core/types";
import { signState, verifyToken } from "./token";

const state: SessionState = {
  id: "s1",
  loan: SEED_LOAN,
  lang: "hi",
  status: "active",
  factIndex: 0,
  facts: [],
  pendingReadback: null,
  noiseStreak: 0,
  coachingFlags: [],
  reviewReason: null,
  ledger: [],
};

describe("session token (R-REL-2)", () => {
  it("round-trips a state", () => {
    expect(verifyToken(signState(state))).toEqual(state);
  });

  it("rejects a tampered payload", () => {
    const [, sig] = signState(state).split(".");
    const forged = Buffer.from(JSON.stringify({ ...state, status: "passed" })).toString("base64url");
    expect(verifyToken(`${forged}.${sig}`)).toBeNull();
  });

  it("rejects a tampered signature and malformed tokens", () => {
    const [payload] = signState(state).split(".");
    expect(verifyToken(`${payload}.AAAA`)).toBeNull();
    expect(verifyToken("garbage")).toBeNull();
    expect(verifyToken("")).toBeNull();
  });
});
