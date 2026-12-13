import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { buildFinishedRecord } from "@/app/api/_lib/record";
import { SEED_LOAN } from "@/core/loan";
import { createSession } from "@/core/session";
import { ComplianceView } from "./ComplianceView";
import { changeWord, elapsed, sealResult } from "./display";

it("R-COMP-2: changes a single word in the copy and numbers turns from one", () => {
  const original = "Borrower response · instalment · pass";
  expect(changeWord(original)).toBe("Borrower response · instalment · fail");
  expect(changeWord("Issued line")).toBe("Edited line");
  expect(sealResult({ valid: false, brokenTurn: 0 })).toBe("Seal broken at turn 1");
  expect(sealResult({ valid: true, brokenTurn: null })).toBe("Seal verified");
});

it("R-COMP-6: elapsed times round to whole seconds without showing 60 seconds", () => {
  expect(elapsed(239_600)).toBe("4m 00s");
  expect(elapsed(181_000)).toBe("3m 01s");
  expect(elapsed(700)).toBe("1s");
});

it("R-COMP-7: server rendering labels seeded checks separately, with their branch and product", () => {
  const { state } = createSession(SEED_LOAN, "hi", "example", "2026-12-13T00:00:00Z");
  const record = buildFinishedRecord(state, { channel: "app", outcome: "not_finished", seeded: true });
  if (!record) throw new Error("Missing example");
  const html = renderToStaticMarkup(createElement(ComplianceView, { initial: {
    store: "memory",
    casesByRecord: {},
    records: [record],
    groups: [{
      branch: record.branch, product: record.product, seeded: true, total: 1,
      outcomes: { passed: 0, branch_review: 0, changed: 0, declined: 0, not_finished: 1 },
      medianMs: 181_000, notChosen: 0, coachingFlags: 0, identityReferrals: 0, offline: 0,
    }],
  } }));
  for (const label of ["Patna", "Microfinance", "Seeded demo", "Not finished", "3m 01s", "Coaching flags", "Change one word"]) {
    expect(html).toContain(label);
  }
  expect(html).not.toContain(SEED_LOAN.borrowerName);
});

it("R-COMP-7: a failed read never looks like no checks", () => {
  const html = renderToStaticMarkup(createElement(ComplianceView, { initial: null }));
  expect(html).toContain("Could not load the records");
});

it("R-REC-5: compliance states the camera result and face-match status for new and legacy records", () => {
  const { state } = createSession(SEED_LOAN, "hi", "camera-record", "2026-12-13T00:00:00Z");
  const render = (identity?: typeof state.identity) => {
    const record = buildFinishedRecord({ ...state, identity, status: "passed" }, { channel: "app" });
    if (!record) throw new Error("Missing example");
    return renderToStaticMarkup(createElement(ComplianceView, { initial: {
      store: "memory", casesByRecord: {}, records: [record], groups: [],
    } }));
  };
  const refused = render({ case: "refused", next: "person", faceMatched: false,
    headTurn: "not_measured", mouthMovement: "not_measured", challengeId: null });
  for (const label of ["Camera refused", "Identity referral", "Branch review requested", "Face not matched"]) {
    expect(refused).toContain(label);
  }
  const absent = render();
  expect(absent).toContain("No camera step recorded");
  expect(absent).toContain("Face not matched");
  expect(absent).not.toContain("Identity referral");
});

it("R-HELP-22: compliance shows the selected check's sealed case summary", () => {
  const { state } = createSession(SEED_LOAN, "hi", "case-example", "2026-12-13T00:00:00Z");
  const record = buildFinishedRecord(state, { channel: "app", outcome: "not_finished" });
  if (!record) throw new Error("Missing example");
  const html = renderToStaticMarkup(createElement(ComplianceView, { initial: {
    store: "memory",
    records: [record],
    groups: [],
    casesByRecord: { [record.id]: [{ ref: "1001", desk: "grievance", amount: 500, openedAt: "2026-12-13T00:00:00Z", dueBy: "2027-01-12T00:00:00Z" }] },
  } }));
  expect(html).toContain("Sealed complaint addenda");
  expect(html).toContain("1001 · Grievance desk");
  expect(html).toContain("₹500 extra charge reported");
  expect(html).toContain("12 Jan 2027");
});

it("R-HELP-23, R-PAY-6: operator controls appear only on eligible demonstrations with access configured", () => {
  const { state } = createSession(SEED_LOAN, "hi", "check-back", "2026-12-13T00:00:00Z");
  const record = buildFinishedRecord(state, { channel: "app", outcome: "passed" });
  if (!record) throw new Error("Missing example");
  const render = (operatorAccess: boolean, seeded = false) => renderToStaticMarkup(createElement(ComplianceView, {
    operatorAccess,
    initial: { casesByRecord: {}, store: "memory", groups: [], records: [{ ...record, seeded }] },
  }));
  expect(render(false)).not.toContain("Operator code");
  expect(render(true, true)).not.toContain("Operator code");
  const html = render(true);
  expect(html).toContain("Operator code");
  expect(html).not.toContain("Ring the test phone");
});

it("R-OFF-5: compliance flags a check with answers held offline, with when held and when graded", () => {
  const { state } = createSession(SEED_LOAN, "hi", "offline-example", "2026-12-13T00:00:00Z");
  const factId = state.facts[0].factId;
  const record = buildFinishedRecord({
    ...state, offlineHeld: [{ factId, heldAt: "unknown", gradedAt: "2026-12-13T00:02:00.000Z" }],
  }, { channel: "app", outcome: "not_finished" });
  if (!record) throw new Error("Missing example");
  const html = renderToStaticMarkup(createElement(ComplianceView, { initial: {
    store: "memory", casesByRecord: {}, records: [record],
    groups: [{
      branch: record.branch, product: record.product, seeded: false, total: 1,
      outcomes: { passed: 0, branch_review: 0, changed: 0, declined: 0, not_finished: 1 },
      medianMs: 1000, notChosen: 0, coachingFlags: 0, identityReferrals: 0, offline: 1,
    }],
  } }));
  for (const label of ["Held offline", "Answers held offline", "at an unknown time", "graded", "reported by the phone"]) {
    expect(html).toContain(label);
  }
});
