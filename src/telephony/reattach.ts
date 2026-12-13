// What the answer webhook returns when a call starts or comes back (R-TEL-21, P-TEL-14).
// The rungs are NarayanaSabari's from pull request 45. The middle one, playing each line
// and recording each answer, is not built: carrier recording stays off until the
// recording's address is private.

import { STORE_PREFIX, type Store } from "@/app/api/_lib/store";
import type { Lang } from "@/core/types";

export const MAX_FAILED_STREAMS = 2;

export type AnswerRung = "stream" | "callback";

export function answerRung(failedStreams: number): AnswerRung {
  return failedStreams < MAX_FAILED_STREAMS ? "stream" : "callback";
}

const DAY_SEC = 24 * 60 * 60;
const KEEP_DAYS = 30;
const triesKey = (callId: string): string => `${STORE_PREFIX.call}tries:${callId}`;
const callbackKey = (callId: string): string => `${STORE_PREFIX.call}callback:${callId}`;

/** A person owes this call a visit or a call back. It names the carrier's call, never a number. */
export interface CallbackAsk {
  version: 1;
  callId: string;
  lang: Lang;
  askedAt: string;
}

/** Counts this answer as a stream offered and says how many before it never opened. */
export async function streamsFailed(store: Store, callId: string): Promise<number> {
  return (await store.incr(triesKey(callId), DAY_SEC)) - 1;
}

/** A stream that opens clears the count, so a drop in the middle of a call does not walk down the ladder. */
export function streamOpened(store: Store, callId: string): Promise<void> {
  return store.del(triesKey(callId));
}

export async function askForCallback(store: Store, callId: string, lang: Lang, now: string): Promise<void> {
  const ask: CallbackAsk = { version: 1, callId, lang, askedAt: now };
  await store.setIfAbsent(callbackKey(callId), JSON.stringify(ask), KEEP_DAYS * DAY_SEC);
}

export async function savedCallback(store: Store, callId: string): Promise<CallbackAsk | null> {
  const raw = await store.get(callbackKey(callId));
  return raw ? (JSON.parse(raw) as CallbackAsk) : null;
}
