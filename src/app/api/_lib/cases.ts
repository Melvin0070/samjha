import { createHmac, randomUUID } from "node:crypto";
import { appendTurn, sealLedger, verifySeal } from "@/core/ledger";
import { getConfig } from "@/lib/config";
import { verifyFinishedRecord, type FinishedRecord } from "./record";
import { getStore, STORE_PREFIX, type Store } from "./store";

export interface CaseSummary {
  ref: string;
  desk: "grievance";
  amount: number;
  openedAt: string;
  dueBy: string;
}

const DRAFT_SECONDS = 10 * 60;
const DUE_DAYS = 30;
const SEAL = /^[0-9a-f]{64}$/u;
const CANCELLED = "cancelled";
const prefix = STORE_PREFIX.case;
const index = (record: FinishedRecord) => prefix + "index:" + record.id;
const draftKey = (id: string) => prefix + "draft:" + id;
const decisionKey = (record: FinishedRecord, id: string) => prefix + "decision:" + record.id + ":" + id;

function draftMac(record: FinishedRecord, id: string, amount: number): string {
  return createHmac("sha256", getConfig().sessionSecret)
    .update(JSON.stringify(["case-draft:v1", record.seal, id, amount])).digest("base64url");
}

export async function draftCase(record: FinishedRecord, amount: number, store = getStore()) {
  const draftId = randomUUID();
  const mac = draftMac(record, draftId, amount);
  await store.set(draftKey(draftId), JSON.stringify({ amount, mac }), DRAFT_SECONDS);
  return draftId;
}

// Each addendum continues the original check's chain without changing the outcome,
// duration or seal. Reconstruct its one system turn when verifying the stored facts.
function addendum(record: FinishedRecord, draftId: string, summary: CaseSummary) {
  const event = JSON.stringify(["extra-charge:v1", record.seal, draftId, summary]);
  return appendTurn(record.ledger, {
    speaker: "system", lang: record.lang, ts: summary.openedAt, factId: null, verdict: null,
    textOrig: event, textEn: event,
  });
}

function verified(record: FinishedRecord, draftId: string, raw: string): CaseSummary {
  const { summary, seal } = JSON.parse(raw) as { summary: CaseSummary; seal: string };
  if (!SEAL.test(seal) || !verifySeal(addendum(record, draftId, summary), getConfig().sessionSecret, seal)) {
    throw new Error("Invalid case addendum");
  }
  return summary;
}

export async function listCases(record: FinishedRecord, store: Store = getStore()): Promise<CaseSummary[]> {
  if (!verifyFinishedRecord(record).valid) throw new Error("Invalid check");
  const ids = new Set(await store.list(index(record)));
  const cases = await Promise.all([...ids].map(async (id) => {
    const raw = await store.get(decisionKey(record, id));
    return raw === null || raw === CANCELLED ? null : verified(record, id, raw);
  }));
  return cases.filter((entry) => entry !== null);
}

export async function decideCase(
  record: FinishedRecord, draftId: string, choice: "yes" | "no", store = getStore(),
): Promise<CaseSummary | "cancelled" | null> {
  if (!verifyFinishedRecord(record).valid) throw new Error("Invalid check");
  const key = decisionKey(record, draftId);
  const prior = await store.get(key);
  if (prior === CANCELLED) return null;
  if (prior !== null) return verified(record, draftId, prior);
  const draft = await store.get(draftKey(draftId));
  if (draft === null) return null;
  const { amount, mac } = JSON.parse(draft) as { amount: number; mac: string };
  if (mac !== draftMac(record, draftId, amount)) return null;
  // A racing no and yes compete for the same key, so only one decision can win.
  if (choice === "no") {
    if (await store.setIfAbsent(key, CANCELLED, DRAFT_SECONDS)) return CANCELLED;
  } else {
    const ref = String(await store.incr(prefix + "sequence"));
    const due = new Date();
    const openedAt = due.toISOString();
    due.setUTCDate(due.getUTCDate() + DUE_DAYS);
    const summary: CaseSummary = { ref, desk: "grievance", amount, openedAt, dueBy: due.toISOString() };
    const seal = sealLedger(addendum(record, draftId, summary), getConfig().sessionSecret);
    // An interrupted write may leave an empty slot. Publishing the index first
    // ensures the opposite failure, a filed case nobody can find, cannot happen.
    await store.append(index(record), draftId);
    if (await store.setIfAbsent(key, JSON.stringify({ summary, seal }))) return summary;
  }
  const winner = await store.get(key);
  return winner === null || winner === CANCELLED ? null : verified(record, draftId, winner);
}
