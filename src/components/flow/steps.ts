import { needEnglish } from "@/core/need";
import type { StatedNeed } from "@/core/types";
import type { SessionView } from "@/lib/api-types";
import { rupees } from "../facts";

/** How the check is run: her voice on this phone, a phone call, or a recorded conversation. */
export type Way = "voice" | "call" | "recording";

export type FlowStep = "loan" | "need" | "camera" | "check" | "release";

export const STEP_LABEL: Record<FlowStep, string> = {
  loan: "Loan",
  need: "Her need",
  camera: "Camera",
  check: "Check",
  release: "Release",
};

/** A recording has no application and no camera, so those steps are not shown for it (R-RUN-11). */
export function stepsFor(way: Way): readonly FlowStep[] {
  return way === "voice" ? ["loan", "need", "camera", "check", "release"] : ["loan", "check", "release"];
}

/** Recordings and calls are of the first loan only. Until the officer chooses, the way that works now is offered. */
export function wayFor(chosen: Way | null, seedLoan: boolean, speechKey: boolean): Way {
  if (!seedLoan) return "voice";
  return chosen ?? (speechKey ? "voice" : "recording");
}

export interface Outcome {
  kind: "release" | "revise" | "reissue" | "declined" | "review" | "ended";
  heading: string;
  detail: string;
}

/** One named ending and its next step for every way a check can stop (R-OUT-11). */
export function outcomeOf(view: SessionView, need: StatedNeed | null): Outcome {
  const { status, signing, loan } = view;
  if (status === "passed" && (signing === undefined || ["chosen", "removed", "not_offered"].includes(signing.insurance))) {
    return {
      kind: "release",
      heading: signing?.insurance === "removed" ? "Revised terms confirmed" : "Check complete",
      detail: "Eligible for a demo release. No funds will move.",
    };
  }
  if (status === "changed" && signing?.insurance === "not_chosen") {
    return {
      kind: "revise",
      heading: "Loan needs a change",
      detail: `She did not choose the ${rupees(signing.quotedPremium)} insurance. The branch can remove it and recheck the cash in hand.`,
    };
  }
  if (status === "changed") {
    const wanted = need?.amount ? rupees(need.amount) : "a smaller amount";
    return {
      kind: "reissue",
      heading: "She wants less money",
      detail: `She chose ${wanted}, not ${rupees(loan.principal)}. The branch must issue new terms before she is checked again.`,
    };
  }
  if (status === "declined") {
    return { kind: "declined", heading: "She declined the loan", detail: "The check is closed. No release." };
  }
  if (status === "branch_review") {
    return {
      kind: "review",
      heading: "Needs branch review",
      detail: view.reviewReason ?? "Samjha stopped the check before every term passed.",
    };
  }
  return { kind: "ended", heading: "Check ended early", detail: "The demo loan stays locked." };
}

/**
 * The two amounts she is choosing between, while that question is open (R-NEED-9). The session view does not
 * carry the question, so it is read from Samjha's own last line.
 */
export function openAmounts(view: SessionView, need: StatedNeed | null): { wanted: number; sanctioned: number } | null {
  if (view.status !== "active" || !need?.amount) return null;
  const last = view.ledger.findLast((turn) => turn.speaker === "samjha")?.textEn;
  const asking = last === needEnglish(view.loan, "amountChoice", need) || last === needEnglish(view.loan, "amountChoiceAgain", need);
  return asking ? { wanted: need.amount, sanctioned: view.loan.principal } : null;
}
