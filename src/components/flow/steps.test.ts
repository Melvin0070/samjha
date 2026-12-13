import { describe, expect, it } from "vitest";
import { SEED_LOAN } from "@/core/loan";
import { SEED_NEED } from "@/core/need";
import { createSession } from "@/core/session";
import type { SessionState } from "@/core/types";
import type { SessionView } from "@/lib/api-types";
import { toView } from "@/app/api/_lib/session-view";
import { openAmounts, outcomeOf, stepsFor, wayFor } from "./steps";

const TS = "2026-12-13T00:00:00.000Z";

function view(patch: Partial<SessionState> = {}): SessionView {
  return { ...toView(createSession(SEED_LOAN, "hi", "flow", TS, "signing", true, SEED_NEED).state), ...patch } as SessionView;
}

const signing = (insurance: "not_chosen" | "removed" | "pending") => ({
  phase: "consent" as const, insurance, quotedPremium: 600, attempts: 1, revision: 0,
});

describe("the signing, step by step", () => {
  it("R-RUN-11: her need and the camera come before the live check, and a recording skips them", () => {
    expect(stepsFor("voice")).toEqual(["loan", "need", "camera", "check", "release"]);
    expect(stepsFor("recording")).toEqual(["loan", "check", "release"]);
  });

  it("R-RUN-11: with no speech key the recording is offered first, and only for the loan that has one", () => {
    expect(wayFor(null, true, false)).toBe("recording");
    expect(wayFor(null, true, true)).toBe("voice");
    expect(wayFor("voice", true, false)).toBe("voice");
    expect(wayFor("recording", false, false)).toBe("voice");
  });

  it("R-OUT-11: every ending has its own name and next step", () => {
    const kind = (patch: Partial<SessionState>) => outcomeOf(view(patch), SEED_NEED).kind;
    expect(kind({ status: "passed", signing: signing("removed") })).toBe("release");
    expect(kind({ status: "changed", signing: signing("not_chosen") })).toBe("revise");
    expect(kind({ status: "declined" })).toBe("declined");
    expect(kind({ status: "branch_review" })).toBe("review");
    expect(kind({ status: "not_finished" })).toBe("ended");
    // A pass whose insurance question was never settled is not offered for release.
    expect(kind({ status: "passed", signing: signing("pending") })).toBe("ended");
  });

  it("R-OUT-11: a lower amount names what she chose and never offers the insurance revision", () => {
    const outcome = outcomeOf(view({ status: "changed", signing: signing("pending") }), SEED_NEED);
    expect(outcome.kind).toBe("reissue");
    expect(outcome.detail).toContain("₹30,000");
    expect(outcome.detail).toContain("₹40,000");
  });

  it("R-NEED-9: both amounts show only while she is choosing between them", () => {
    expect(openAmounts(view(), SEED_NEED)).toEqual({ wanted: 30000, sanctioned: 40000 });
    expect(openAmounts(view(), null)).toBeNull();
    expect(openAmounts(view({ status: "changed" }), SEED_NEED)).toBeNull();
    const enough = toView(createSession(SEED_LOAN, "hi", "flow", TS, "signing", true, { ...SEED_NEED, amount: 40000 }).state);
    expect(openAmounts(enough, { ...SEED_NEED, amount: 40000 })).toBeNull();
  });
});
