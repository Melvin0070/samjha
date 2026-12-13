import { createHmac } from "node:crypto";
import { appendTurn, sealLedger, verifySeal } from "@/core/ledger";
import { getConfig } from "@/lib/config";
import type { PrivateOutcome } from "@/telephony/private-check-call";
import { verifyFinishedRecord, type FinishedRecord } from "./record";
import { findReleasedDemoRecord } from "./record-release-proof";
import { STORE_PREFIX, type Store } from "./store";

type Referred = Extract<PrivateOutcome, { result: "referred" }>;
export type PrivateCheckEntry = { at: string } & (
  { result: "confirmed" } | (Referred & { ref: string; desk: "non_sales" })
);

const SEAL = /^[0-9a-f]{64}$/u;
const REF_LENGTH = 16;
const STEPS = new Set<Referred["step"]>(["privacy", "still_wants", "no_extra_fee", "household_total"]);
const keyFor = (record: FinishedRecord) => `${STORE_PREFIX.case}private-check:${record.id}`;

function summarize(record: FinishedRecord, outcome: PrivateOutcome, at: string): PrivateCheckEntry {
  if (new Date(at).toISOString() !== at) throw new Error("Invalid private check time");
  if (outcome.result === "confirmed") return { result: "confirmed", at };
  if (outcome.result !== "referred" || !STEPS.has(outcome.step)) throw new Error("Invalid private check outcome");
  const digest = createHmac("sha256", getConfig().sessionSecret)
    .update(JSON.stringify(["private-check-ref:v1", record.id, record.seal])).digest("base64url");
  return { result: "referred", step: outcome.step, at, ref: `PC-${digest.slice(0, REF_LENGTH)}`, desk: "non_sales" };
}

function addendum(record: FinishedRecord, entry: PrivateCheckEntry) {
  const text = JSON.stringify(["private-check:v1", record.id, record.seal, entry]);
  return appendTurn(record.ledger, {
    speaker: "system", ts: entry.at, lang: record.lang, factId: null, verdict: null,
    textOrig: text, textEn: text,
  });
}

export async function readPrivateCheck(store: Store, record: FinishedRecord): Promise<PrivateCheckEntry | null> {
  if (!verifyFinishedRecord(record).valid) throw new Error("Invalid private check record");
  const raw = await store.get(keyFor(record));
  if (raw === null) return null;
  const { entry, seal } = JSON.parse(raw) as { entry: PrivateCheckEntry; seal: string };
  if (!SEAL.test(seal) || !verifySeal(addendum(record, entry), getConfig().sessionSecret, seal)) {
    throw new Error("Invalid private check addendum");
  }
  return entry;
}

export async function savePrivateCheck(store: Store, record: FinishedRecord, outcome: PrivateOutcome, at: string): Promise<void> {
  const released = await findReleasedDemoRecord(store, record.id);
  if (!released || released.seal !== record.seal || !verifyFinishedRecord(record).valid) {
    throw new Error("Private check requires the verified released record");
  }
  const entry = summarize(released, outcome, at);
  const seal = sealLedger(addendum(released, entry), getConfig().sessionSecret);
  if (await store.setIfAbsent(keyFor(released), JSON.stringify({ entry, seal }))) return;
  const saved = await readPrivateCheck(store, released);
  if (saved?.result !== entry.result || (saved.result === "referred" && entry.result === "referred" && saved.step !== entry.step)) {
    throw new Error("Different private check already recorded");
  }
}
