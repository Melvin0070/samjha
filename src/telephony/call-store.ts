import type { SessionState } from "@/core/types";
import { STORE_PREFIX, type Store } from "@/app/api/_lib/store";

// A call that is still on the line is useless after this; it also bounds what a dropped call leaves behind.
export const CALL_TTL_SEC = 60 * 60;

/** What a fresh stream needs to go on at the same question (R-TEL-13). The call flow owns the shape of `call`. */
export interface CallSnapshot<C> {
  call: C;
  session: SessionState;
  /** Epoch milliseconds, passed in by the caller. */
  savedAt: number;
}

export function callKey(callId: string): string {
  return `${STORE_PREFIX.call}${callId}`;
}

/** Saved after every turn, so a new stream on any instance picks up where the last one stopped. */
export async function saveCall<C>(store: Store, callId: string, snapshot: CallSnapshot<C>): Promise<void> {
  await store.set(callKey(callId), JSON.stringify(snapshot), CALL_TTL_SEC);
}

export async function loadCall<C>(store: Store, callId: string): Promise<CallSnapshot<C> | null> {
  const raw = await store.get(callKey(callId));
  return raw === null ? null : (JSON.parse(raw) as CallSnapshot<C>);
}

export async function dropCall(store: Store, callId: string): Promise<void> {
  await store.del(callKey(callId));
}
