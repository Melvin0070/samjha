// The life of a call across webhooks and streams: what `answer` returns, what a stream
// resumes from, what a hang-up leaves. Everything goes through the Store under `call:`.
import type { Store } from "@/app/api/_lib/store";
import { STORE_PREFIX } from "@/app/api/_lib/store";
import { SEED_LOAN } from "@/core/loan";
import { createSession } from "@/core/session";
import { FACT_ORDER, type Loan } from "@/core/types";
import { type CallState, createCall } from "@/telephony/call-flow";
import { CALL_TTL_SEC, type CallSnapshot, loadCall, saveCall } from "@/telephony/call-store";
import { lookupCaller } from "@/telephony/caller";
import { callbackXml, playAndRecordXml, sealOnHangup } from "@/telephony/fallback-xml";
import { answerRung, nextFailedStreams } from "@/telephony/reattach";
import { signTicket } from "@/telephony/ticket";
import { DEMO_NOTICE_HI, DISCLOSURE_HI, hangupXml, streamXml } from "@/telephony/xml";

/** Plivo opens the stream within seconds of reading the XML; a stale ticket is refused. */
export const TICKET_TTL_MS = 60_000;
const CALL_LANG = "hi";
const CALLBACK_LINE = "branch_review";

/** Per-call bookkeeping that outlives one stream. Holds a masked number only (R-TEL-20). */
export interface CallMeta {
  loan: Loan;
  demo: boolean;
  masked: string;
  failedStreams: number;
  /** A stream was offered and has not yet sent `start`. */
  streamPending: boolean;
  playAndRecordTried: boolean;
}

const key = (callId: string, part: string): string => `${STORE_PREFIX.call}${callId}:${part}`;
export const endedKey = (callId: string): string => key(callId, "ended");
export const metaKey = (callId: string): string => key(callId, "meta");
export const callbackKey = (callId: string): string => key(callId, "callback");

export async function readMeta(store: Store, callId: string): Promise<CallMeta | null> {
  const raw = await store.get(metaKey(callId));
  return raw === null ? null : (JSON.parse(raw) as CallMeta);
}

async function writeMeta(store: Store, callId: string, meta: CallMeta): Promise<void> {
  await store.set(metaKey(callId), JSON.stringify(meta), CALL_TTL_SEC);
}

export interface AnswerInput {
  callId: string;
  from: string;
  origin: string;
  secret: string;
  nowMs: number;
}

/** The XML for a call that starts or comes back (R-TEL-13, R-TEL-14, R-TEL-20). */
export async function answerCall(store: Store, input: AnswerInput): Promise<string> {
  const { callId, origin, nowMs } = input;
  if ((await store.get(endedKey(callId))) !== null) return hangupXml();
  let meta = await readMeta(store, callId);
  const firstAnswer = meta === null;
  if (meta === null) {
    const found = await lookupCaller(store, input.from, input.secret);
    meta = { ...found, failedStreams: 0, streamPending: false, playAndRecordTried: false };
  } else if (meta.streamPending) {
    meta = { ...meta, failedStreams: nextFailedStreams(meta.failedStreams, false) };
  }
  const rung = answerRung(meta.failedStreams, meta.playAndRecordTried);
  if (rung === "stream") {
    await writeMeta(store, callId, { ...meta, streamPending: true });
    const ticket = signTicket(callId, nowMs + TICKET_TTL_MS, input.secret);
    const notices = meta.demo ? [DISCLOSURE_HI, DEMO_NOTICE_HI] : [DISCLOSURE_HI];
    return streamXml(origin, ticket, firstAnswer ? notices : []);
  }
  if (rung === "play_and_record") {
    // shortcut: plays the current question and records once, then the next answer is the callback rung;
    // grading the recording needs a route that fetches RecordUrl, built with the record lane.
    await writeMeta(store, callId, { ...meta, streamPending: false, playAndRecordTried: true });
    const snapshot = await loadCall<CallState>(store, callId);
    const fact = FACT_ORDER[snapshot?.session.factIndex ?? 0] ?? FACT_ORDER[0];
    return playAndRecordXml(`${origin}/audio/${CALL_LANG}/ask.${fact}.mp3`, `${origin}/api/tel/answer`);
  }
  await store.set(
    callbackKey(callId),
    JSON.stringify({ masked: meta.masked, at: nowMs, reason: "streams_failed" }),
    CALL_TTL_SEC,
  );
  await store.set(endedKey(callId), "callback", CALL_TTL_SEC);
  return callbackXml(`${origin}/audio/${CALL_LANG}/${CALLBACK_LINE}.mp3`);
}

/** The stream sent `start`: it opened, so the ladder resets. */
export async function streamOpened(store: Store, callId: string): Promise<void> {
  const meta = await readMeta(store, callId);
  if (meta) await writeMeta(store, callId, { ...meta, streamPending: false, failedStreams: nextFailedStreams(meta.failedStreams, true) });
}

/**
 * The call state a stream starts from: the saved one at the same question, or a fresh check
 * on the caller's loan. A resumed call replays the last turn's lines, so nothing passed is asked again.
 */
export async function startingState(store: Store, callId: string, nowIso: string): Promise<CallState> {
  const saved = await loadCall<CallState>(store, callId);
  if (saved && saved.call.phase !== "ended") {
    return {
      ...saved.call,
      session: saved.session,
      phase: "idle",
      checkpoint: null,
      timerId: null,
      gradeId: null,
      speechFromMs: null,
      overlapped: false,
      barged: false,
    };
  }
  const meta = await readMeta(store, callId);
  return createCall(createSession(meta?.loan ?? SEED_LOAN, CALL_LANG, `call-${callId}`, nowIso));
}

/**
 * Saved after every turn (R-TEL-13). A closed socket looks the same as a drop, so a state
 * ended only by the socket closing does not overwrite the last turn; the hang-up webhook decides.
 */
export async function saveTurn(store: Store, callId: string, state: CallState, nowMs: number): Promise<void> {
  if (state.phase === "ended" && state.endReason === "hangup") return;
  await saveCall(store, callId, { call: state, session: state.session, savedAt: nowMs });
  // A save still queued when she hung up lands after the seal, so the seal is laid again over it (R-TEL-17).
  if ((await store.get(endedKey(callId))) === "hangup") await sealCall(store, callId, nowMs);
}

/** She hung up: seal the record as it stands, not finished, and never start the call again (R-TEL-17). */
export async function sealCall(store: Store, callId: string, nowMs: number): Promise<CallSnapshot<CallState> | null> {
  await store.set(endedKey(callId), "hangup", CALL_TTL_SEC);
  const saved = await loadCall<CallState>(store, callId);
  if (!saved) return null;
  const session = sealOnHangup(saved.session);
  const sealed = { call: { ...saved.call, phase: "ended" as const, session }, session, savedAt: nowMs };
  await saveCall(store, callId, sealed);
  return sealed;
}
