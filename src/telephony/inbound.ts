import { STORE_PREFIX, type Store } from "@/app/api/_lib/store";

const HISTORY = `${STORE_PREFIX.call}lim:inbound`;
const PER_DAY = 20;
const SIMULTANEOUS = 3;
const DURATION_MS = 6 * 60 * 1000;
const DAY_SEC = 24 * 60 * 60;
const DAY_MS = DAY_SEC * 1000;
const KEEP_SEC = 2 * DAY_SEC;

interface Admission {
  callId: string;
  start: number;
  closed: boolean;
}

function history(raw: string | null, now: number): Admission[] {
  if (raw === null) return [];
  const saved: unknown = JSON.parse(raw);
  if (!Array.isArray(saved) || !saved.every((item) =>
    typeof item?.callId === "string" && Number.isSafeInteger(item.start) && typeof item.closed === "boolean"
  )) {
    throw new Error("Invalid inbound call history");
  }
  // Keep expired and closed IDs past midnight so a late redirect cannot start a fresh call.
  return saved.filter((item) => item.start > now - KEEP_SEC * 1000);
}

function activeUntil(call: Admission | undefined, now: number): number | null {
  if (!call || call.closed || call.start + DURATION_MS <= now) return null;
  return call.start + DURATION_MS;
}

export function createInboundAdmission(store: Store, nowMs: () => number) {
  // A single media worker owns admissions. One write commits both limits and the deadline together.
  let pending = Promise.resolve();
  function serial<T>(work: (calls: Admission[], now: number) => Promise<T> | T): Promise<T> {
    const result = pending.then(async () => {
      const raw = await store.get(HISTORY);
      const now = nowMs();
      return work(history(raw, now), now);
    });
    pending = result.then(() => undefined, () => undefined);
    return result;
  }

  return {
    admit(callId: string): Promise<number | null> {
      return serial(async (calls, now) => {
        const existing = calls.find((call) => call.callId === callId);
        if (existing) return activeUntil(existing, now);
        if (calls.filter((call) => activeUntil(call, now) !== null).length >= SIMULTANEOUS) return null;
        const midnight = now - now % DAY_MS;
        if (calls.filter((call) => call.start >= midnight).length >= PER_DAY) return null;
        calls.push({ callId, start: now, closed: false });
        await store.set(HISTORY, JSON.stringify(calls), KEEP_SEC);
        return now + DURATION_MS;
      });
    },
    deadline(callId: string): Promise<number | null> {
      return serial((calls, now) => activeUntil(calls.find((call) => call.callId === callId), now));
    },
    finish(callId: string): Promise<void> {
      return serial(async (calls) => {
        const existing = calls.find((call) => call.callId === callId);
        if (!existing || existing.closed) return;
        existing.closed = true;
        await store.set(HISTORY, JSON.stringify(calls), KEEP_SEC);
      });
    },
  };
}
