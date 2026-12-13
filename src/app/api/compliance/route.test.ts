import { afterEach, expect, it, vi } from "vitest";
import { BANK_LOAN, GOLD_LOAN, SECOND_LOAN, SEED_LOAN } from "@/core/loan";
import { createSession } from "@/core/session";
import type { SessionStatus } from "@/core/types";
import { listFinishedRecords, saveFinishedRecord, verifyFinishedRecord } from "../_lib/record";
import { getComplianceSnapshot, type ComplianceSnapshot } from "../_lib/record-compliance";
import { getStore, resetStoreForTests } from "../_lib/store";
import { GET } from "./route";

const START = "2026-12-13T00:00:00.000Z";
const MS_PER_SECOND = 1000;

async function save(id: string, status: SessionStatus, seconds: number, loan = SEED_LOAN) {
  const { state } = createSession(loan, "hi", id, START);
  return saveFinishedRecord({ ...state, status }, {
    channel: "app", endedAt: new Date(Date.parse(START) + seconds * MS_PER_SECOND).toISOString(),
  });
}

afterEach(() => {
  vi.restoreAllMocks();
  resetStoreForTests();
});

it("R-COMP-6, R-COMP-7: reports odd and even medians by branch and product and keeps examples separate", async () => {
  await save("first", "passed", 300);
  await save("second", "branch_review", 180);
  await save("third", "passed", 240);
  await save("fourth", "passed", 90, SECOND_LOAN);
  const latest = await save("private-session", "declined", 330, SECOND_LOAN);
  const snapshot = await getComplianceSnapshot();
  expect(snapshot.groups.filter((g) => !g.seeded)).toEqual(expect.arrayContaining([
    expect.objectContaining({ branch: "Patna", product: "Microfinance", total: 3, medianMs: 240_000,
      outcomes: expect.objectContaining({ passed: 2, branch_review: 1, declined: 0 }) }),
    expect.objectContaining({ branch: "Gaya", product: "Microfinance", total: 2, medianMs: 210_000,
      outcomes: expect.objectContaining({ passed: 1, declined: 1 }) }),
  ]));
  expect(snapshot.records[0]).toEqual(latest);
  const response = await GET();
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toContain("no-store");
  expect(await response.json()).toEqual(snapshot);
  for (const value of [SEED_LOAN.borrowerName, "private-session", "officer"]) {
    expect(JSON.stringify(snapshot)).not.toContain(value);
  }
});

it("R-COMP-2, R-COMP-7: sealed examples are reproducible, labelled and never written to the record store", async () => {
  const snapshot: ComplianceSnapshot = await (await GET()).json();
  expect(snapshot.store).toBe("memory");
  expect(snapshot.records.length).toBeGreaterThan(0);
  expect(new Set(snapshot.records.map((record) => record.id)).size).toBe(snapshot.records.length);
  for (const record of snapshot.records) {
    expect(record).toMatchObject({ seeded: true, demo: true });
    expect(verifyFinishedRecord(record).valid).toBe(true);
  }
  expect(snapshot.groups).toContainEqual(expect.objectContaining({
    branch: "Patna", seeded: true, notChosen: 1, coachingFlags: 1,
    outcomes: expect.objectContaining({ changed: 1, passed: 1, branch_review: 1 }),
  }));
  expect(snapshot.groups).toContainEqual(expect.objectContaining({
    branch: "Gaya", seeded: true, outcomes: expect.objectContaining({ passed: 1, declined: 1, not_finished: 1 }),
  }));
  expect(await getComplianceSnapshot()).toEqual(snapshot);
  expect(await listFinishedRecords()).toEqual([]);
});

it("R-COMP-7: gold, bank and microfinance checks are grouped separately within a branch", async () => {
  await save("gold-check", "passed", 180, GOLD_LOAN);
  await save("bank-check", "changed", 240, BANK_LOAN);
  await save("microfinance-check", "passed", 300);
  const snapshot: ComplianceSnapshot = await (await GET()).json();
  const groups = snapshot.groups.filter(({ seeded }) => !seeded);
  expect(groups).toHaveLength(3);
  expect(groups).toEqual(expect.arrayContaining([
    expect.objectContaining({ branch: "Patna", product: "Gold loan", total: 1, medianMs: 180_000,
      outcomes: expect.objectContaining({ passed: 1 }) }),
    expect.objectContaining({ branch: "Patna", product: "Bank loan", total: 1, medianMs: 240_000,
      outcomes: expect.objectContaining({ changed: 1 }) }),
    expect.objectContaining({ branch: "Patna", product: "Microfinance", total: 1, medianMs: 300_000,
      outcomes: expect.objectContaining({ passed: 1 }) }),
  ]));
});

it("R-COMP-7: a failed store never becomes a seeded-only success", async () => {
  vi.spyOn(getStore(), "list").mockRejectedValue(new Error("private-store-detail"));
  const response = await GET();
  expect(response.status).toBe(503);
  expect(await response.json()).toEqual({ error: "compliance records unavailable" });
});

it("R-REC-5: verified identity referrals are counted separately from the signing outcome", async () => {
  const { state } = createSession(SEED_LOAN, "hi", "referral", START);
  await saveFinishedRecord({ ...state, status: "passed", identity: {
    case: "refused", next: "person", faceMatched: false,
    challengeId: null, headTurn: "not_measured", mouthMovement: "not_measured",
  } }, { channel: "app" });
  await save("without-camera-step", "passed", 30);
  const response = await GET();
  const snapshot: ComplianceSnapshot = await response.json();
  expect(snapshot.groups.find((group) => !group.seeded)).toMatchObject({
    identityReferrals: 1, outcomes: { passed: 2, branch_review: 0 },
  });
});
