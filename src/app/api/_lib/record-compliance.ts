import { listCases, type CaseSummary } from "./cases";
import { listFinishedRecords, verifyFinishedRecord, type FinishedOutcome, type FinishedRecord } from "./record";
import { complianceExamples } from "./record-compliance-examples";
import { storeKind, type StoreKind } from "./store";

export interface ComplianceGroup {
  branch: FinishedRecord["branch"];
  product: FinishedRecord["product"];
  seeded: boolean;
  total: number;
  outcomes: Record<FinishedOutcome, number>;
  notChosen: number;
  coachingFlags: number;
  identityReferrals: number;
  /** Checks with answers held offline and graded on reconnect (R-OFF-5). */
  offline: number;
  medianMs: number;
}

export interface ComplianceSnapshot {
  groups: ComplianceGroup[];
  records: FinishedRecord[];
  casesByRecord: Record<string, CaseSummary[]>;
  store: StoreKind;
}

function summarize(records: FinishedRecord[]): ComplianceGroup {
  const { branch, product, seeded } = records[0];
  const outcomes: ComplianceGroup["outcomes"] = { passed: 0, changed: 0, declined: 0, branch_review: 0, not_finished: 0 };
  const elapsed: number[] = [];
  let notChosen = 0;
  let coachingFlags = 0;
  let identityReferrals = 0;
  let offline = 0;
  for (const record of records) {
    outcomes[record.outcome] += 1;
    // The subsequent revised check reports "removed" for the same refusal.
    if (record.insurance === "not_chosen") notChosen += 1;
    coachingFlags += record.coachingFlags.length;
    if (record.identity?.next === "person") identityReferrals += 1;
    if (record.offlineHeld?.length) offline += 1;
    elapsed.push(Date.parse(record.endedAt) - Date.parse(record.startedAt));
  }
  elapsed.sort((a, b) => a - b);
  const total = records.length;
  const medianMs = (elapsed[Math.floor((total - 1) / 2)] + elapsed[Math.floor(total / 2)]) / 2;
  return { branch, product, seeded, total, outcomes, notChosen, coachingFlags, identityReferrals, offline, medianMs };
}

export async function getComplianceSnapshot(): Promise<ComplianceSnapshot> {
  const stored = await listFinishedRecords();
  const examples = complianceExamples();
  if (examples.some((record) => !verifyFinishedRecord(record).valid)) throw new Error("Invalid compliance example");
  const records = [...stored, ...examples];
  const groups = Map.groupBy(records, ({ branch, product, seeded }) => JSON.stringify([branch, product, seeded]));
  const caseEntries = await Promise.all(stored.map(async (record) => [record.id, await listCases(record)] as const));
  const casesByRecord = Object.fromEntries(caseEntries.filter(([, cases]) => cases.length > 0));
  return { records, casesByRecord, groups: [...groups.values()].map(summarize), store: storeKind() };
}
