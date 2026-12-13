// Seals a call that has no live stream: the carrier said she hung up after the
// stream had already gone.

import { saveFinishedRecord } from "@/app/api/_lib/record";
import { STORE_PREFIX, type Store } from "@/app/api/_lib/store";
import type { CallRecord } from "./call";
import type { EndReason } from "./call-flow";

const RECORD_TTL_SEC = 86_400;

export async function savedCall(store: Store, callId: string): Promise<CallRecord | null> {
  const raw = await store.get(`${STORE_PREFIX.call}${callId}`);
  if (!raw) {
    return null;
  }
  try {
    const record = JSON.parse(raw) as CallRecord;
    return record.version === 1 ? record : null;
  } catch {
    return null;
  }
}

export async function savePhoneEnding(store: Store, record: CallRecord): Promise<void> {
  if (record.endReason !== null && record.outcome !== "active") {
    await saveFinishedRecord(record.session, { channel: "phone", outcome: record.outcome, endedAt: record.updatedAt }, store);
  }
}

/** R-TEL-17: a check still open when the call ended is not finished. A sealed one is left as it is. */
export async function sealCall(store: Store, callId: string, reason: EndReason, now: string): Promise<CallRecord | null> {
  const record = await savedCall(store, callId);
  if (!record) return null;
  if (record.endReason !== null) {
    await savePhoneEnding(store, record);
    return record;
  }
  const outcome = record.outcome === "active" ? "not_finished" : record.outcome;
  const sealed: CallRecord = { ...record, outcome, endReason: reason, updatedAt: now };
  await store.set(`${STORE_PREFIX.call}${callId}`, JSON.stringify(sealed), RECORD_TTL_SEC);
  await savePhoneEnding(store, sealed);
  return sealed;
}
