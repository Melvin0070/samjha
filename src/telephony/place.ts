// A call the app asked for (R-TEL-15) and what the officer's screen may see of it (R-TEL-19).
// The number rung is the team's demonstration phone and nothing else, until numbers come
// from a lender's loan record. It is never written down: the proof keeps its masked form.

import { STORE_PREFIX, type Store } from "@/app/api/_lib/store";
import { reviseSigningLoan } from "@/core/session";
import type { FactId, FactProgress, InsuranceChoice, Lang, SayItem, SessionState, Verdict } from "@/core/types";
import type { CallOutcome, CallPlan } from "./call";
import type { EndReason } from "./call-flow";
import { callRequest, maskNumber, outboundProblem, type PlivoRequest } from "./outbound";
import { savedCall } from "./seal";

export const MAX_CALLS_PER_SESSION = 3;
export const MAX_CALLS_PER_DAY = 20;

const REF = /^[\w-]{8,64}$/;
const SESSION_ID = /^[\w-]{8,64}$/;
const LEDGER_HEAD = /^[0-9a-f]{16,128}$/;
const DAY_SEC = 24 * 60 * 60;
const PROOF_DAYS = 30;
const DAY_CHARS = 10;
/** Past the ring time with no answer, the screen stops saying "ringing". */
const NO_ANSWER_MS = 75_000;
const HTTP_UNAVAILABLE = 503;
const HTTP_TOO_MANY = 429;
const HTTP_BAD = 400;
const HTTP_BAD_GATEWAY = 502;
const HTTP_CONFLICT = 409;
const HTTP_NOT_FOUND = 404;

const dailyKey = (iso: string): string => `${STORE_PREFIX.call}lim:d:${iso.slice(0, DAY_CHARS)}`;

export async function callsRemaining(store: Store, nowMs: number): Promise<number | null> {
  const used = Number(await store.get(dailyKey(new Date(nowMs).toISOString())));
  if (!Number.isSafeInteger(used) || used < 0) return null;
  return Math.max(0, MAX_CALLS_PER_DAY - used);
}

const askKey = (ref: string): string => `${STORE_PREFIX.call}ask:${ref}`;
const refKey = (ref: string): string => `${STORE_PREFIX.call}ref:${ref}`;
const ofKey = (callId: string): string => `${STORE_PREFIX.call}of:${callId}`;
const openKey = (ref: string): string => `${STORE_PREFIX.call}open:${ref}`;
const revisedKey = (ref: string): string => `${STORE_PREFIX.call}revised:${ref}`;

/** Proof that a person asked for the call, kept whether or not the carrier took it. */
export interface CallAsk {
  version: 1;
  ref: string;
  sessionId: string;
  lang: Lang;
  askedAt: string;
  /** The head of the asking session's ledger: ties the request to that check as it stood. */
  ledgerHead: string;
  /** Masked. The number itself is in the request to the carrier and nowhere else. */
  to: string;
  /** Null until the carrier answers the request. */
  sent: boolean | null;
  /** The check the call runs; absent for the six terms alone. */
  flow?: "signing";
  /** The earlier call whose refused insurance this call's revised terms answer (R-TEL-23). */
  revises?: string;
}

export interface PlaceDeps {
  store: Store;
  nowMs: () => number;
  newRef: () => string;
  /** Where the carrier reaches the worker. */
  publicUrl: string;
  /** Null means "key not set". */
  carrier: { authId: string; authToken: string; from: string } | null;
  demoPhone: string;
  /** Sends the request; true when the carrier accepted it. */
  send: (request: PlivoRequest) => Promise<boolean>;
}

export type Placed = { ok: true; ref: string } | { ok: false; status: number; error: string };

const refused = (status: number, error: string): Placed => ({ ok: false, status, error });

export interface CallWanted {
  sessionId: string;
  lang: Lang;
  ledgerHead: string;
  flow?: "signing";
  revises?: string;
}

export async function placeCall(deps: PlaceDeps, ask: CallWanted): Promise<Placed> {
  const { store, carrier } = deps;
  if (!carrier || deps.demoPhone === "") {
    return refused(HTTP_UNAVAILABLE, "key not set");
  }
  if (!SESSION_ID.test(ask.sessionId) || !LEDGER_HEAD.test(ask.ledgerHead)) {
    return refused(HTTP_BAD, "not a session");
  }
  if (outboundProblem({ from: carrier.from, to: deps.demoPhone })) {
    return refused(HTTP_UNAVAILABLE, "the demonstration phone is not set to an Indian mobile");
  }
  const now = new Date(deps.nowMs()).toISOString();
  const forSession = await store.incr(`${STORE_PREFIX.call}lim:s:${ask.sessionId}`, DAY_SEC);
  if (forSession > MAX_CALLS_PER_SESSION) {
    return refused(HTTP_TOO_MANY, "this check has asked for all the calls it may");
  }
  const today = await store.incr(dailyKey(now), 2 * DAY_SEC);
  if (today > MAX_CALLS_PER_DAY) {
    return refused(HTTP_TOO_MANY, "no more calls today");
  }
  const ref = deps.newRef();
  const proof: CallAsk = { version: 1, ref, sessionId: ask.sessionId, lang: ask.lang, askedAt: now, ledgerHead: ask.ledgerHead, to: maskNumber(deps.demoPhone), sent: null, ...(ask.flow && { flow: ask.flow }), ...(ask.revises && { revises: ask.revises }) };
  // Written before the phone rings: a call with no proof behind it cannot exist.
  await store.set(askKey(ref), JSON.stringify(proof), PROOF_DAYS * DAY_SEC);
  const request = callRequest({
    authId: carrier.authId,
    authToken: carrier.authToken,
    from: carrier.from,
    to: deps.demoPhone,
    answerUrl: `${deps.publicUrl}/tel/answer/${ask.lang}/${ref}`,
    hangupUrl: `${deps.publicUrl}/tel/hangup`,
  });
  const sent = await deps.send(request).catch(() => false);
  await store.set(askKey(ref), JSON.stringify({ ...proof, sent }), PROOF_DAYS * DAY_SEC);
  return sent ? { ok: true, ref } : refused(HTTP_BAD_GATEWAY, "the carrier did not take the call");
}

export async function savedAsk(store: Store, ref: string): Promise<CallAsk | null> {
  if (!REF.test(ref)) {
    return null;
  }
  const raw = await store.get(askKey(ref));
  if (!raw) {
    return null;
  }
  try {
    const ask = JSON.parse(raw) as CallAsk;
    return ask.version === 1 ? ask : null;
  } catch {
    return null;
  }
}

/** Ties the carrier's call to the request behind it. The first call to answer keeps the tie. */
export async function linkCall(store: Store, ref: string, callId: string): Promise<boolean> {
  if (!(await savedAsk(store, ref))) {
    return false;
  }
  await store.setIfAbsent(refKey(ref), callId, DAY_SEC);
  if ((await store.get(refKey(ref))) !== callId) {
    return false;
  }
  await store.set(ofKey(callId), ref, DAY_SEC);
  return true;
}

interface Opening {
  state: SessionState;
  say: SayItem[];
}

/** What a call is for: the check its request named, and the revised terms it opens on when it follows a refusal. */
export async function callPlan(store: Store, callId: string): Promise<CallPlan | null> {
  const ref = await store.get(ofKey(callId));
  const ask = ref ? await savedAsk(store, ref) : null;
  if (!ask) {
    return null;
  }
  if (!ask.revises) {
    return { flow: ask.flow };
  }
  try {
    const raw = await store.get(openKey(ask.ref));
    if (raw) {
      return { flow: ask.flow, resume: JSON.parse(raw) as Opening };
    }
  } catch {
    // Fall through: the terms are worked out again from the call they revise.
  }
  const earlier = await store.get(refKey(ask.revises));
  const record = earlier ? await savedCall(store, earlier) : null;
  const revised = record ? reviseSigningLoan(record.session, ask.askedAt) : null;
  // With no revised terms to open on, the call says nothing: the old amount is never spoken on it.
  return revised ? { flow: ask.flow, resume: { state: revised.state, say: revised.say } } : { flow: ask.flow, lost: true };
}

/** True while the refusal on this call still waits for the branch: never revised, or the ring that followed went unanswered. */
async function awaitsBranch(store: Store, ref: string, nowMs: number): Promise<boolean> {
  const next = await store.get(revisedKey(ref));
  const ask = next ? await savedAsk(store, next) : null;
  if (!next || !ask) {
    return next === null;
  }
  const answered = (await store.get(refKey(next))) !== null;
  return !answered && nowMs - Date.parse(ask.askedAt) > NO_ANSWER_MS;
}

/**
 * R-TEL-23: the branch has taken the insurance off after she refused it on a call. The terms are
 * revised by the same rule as in the app, and the phone rings again to hear the new amount said back.
 */
export async function reviseAndRing(deps: PlaceDeps, wanted: { sessionId: string; ref: string }): Promise<Placed> {
  const { store } = deps;
  const ask = await savedAsk(store, wanted.ref);
  const callId = ask ? await store.get(refKey(ask.ref)) : null;
  const record = callId ? await savedCall(store, callId) : null;
  if (!ask || !record || ask.sessionId !== wanted.sessionId) {
    return refused(HTTP_NOT_FOUND, "no such call");
  }
  const now = new Date(deps.nowMs()).toISOString();
  // The first call must be over: a phone still hearing its last line cannot be rung.
  const over = record.outcome === "changed" && record.endReason !== null;
  const revised = over ? reviseSigningLoan(record.session, now) : null;
  if (!revised) {
    return refused(HTTP_CONFLICT, "this call has no refused insurance to remove");
  }
  if (!(await awaitsBranch(store, ask.ref, deps.nowMs()))) {
    return refused(HTTP_CONFLICT, "the insurance was already removed for this call");
  }
  const ref = deps.newRef();
  await store.del(revisedKey(ask.ref));
  // One revision for one refusal, however many times the button is pressed.
  if (!(await store.setIfAbsent(revisedKey(ask.ref), ref, DAY_SEC))) {
    return refused(HTTP_CONFLICT, "the insurance was already removed for this call");
  }
  const opening: Opening = { state: revised.state, say: revised.say };
  // Kept even when the carrier seems not to take the call: a phone that rings anyway still opens on the revised terms.
  await store.set(openKey(ref), JSON.stringify(opening), DAY_SEC);
  const placed = await placeCall(
    { ...deps, newRef: () => ref },
    { sessionId: ask.sessionId, lang: ask.lang, ledgerHead: ask.ledgerHead, flow: "signing", revises: ask.ref },
  );
  if (!placed.ok) {
    await store.del(revisedKey(ask.ref));
  }
  return placed;
}

export type CallViewState = "ringing" | "no_answer" | "on" | Exclude<CallOutcome, "active">;

/** What the officer's screen is given: where the call is and each graded turn. No number, no words of hers. */
export interface CallView {
  state: CallViewState;
  lang: Lang;
  endReason: EndReason | null;
  factIndex: number;
  facts: { factId: FactId; status: FactProgress["status"] }[];
  turns: { seq: number; factId: FactId | null; verdict: Verdict }[];
  /** Her choice on the insurance, on a signing check; null on the six terms alone. */
  insurance: InsuranceChoice | null;
  /** She refused the insurance and the branch has not yet taken it off. */
  canRevise: boolean;
}

export async function callView(store: Store, ref: string, nowMs: number): Promise<CallView | null> {
  const ask = await savedAsk(store, ref);
  if (!ask) {
    return null;
  }
  const callId = await store.get(refKey(ref));
  const record = callId ? await savedCall(store, callId) : null;
  if (!record) {
    const waited = nowMs - Date.parse(ask.askedAt);
    const state: CallViewState = ask.sent === false || waited > NO_ANSWER_MS ? "no_answer" : "ringing";
    return { state, lang: ask.lang, endReason: null, factIndex: 0, facts: [], turns: [], insurance: null, canRevise: false };
  }
  const { session } = record;
  const turns: CallView["turns"] = [];
  for (const turn of session.ledger) {
    if (turn.speaker === "borrower" && turn.verdict !== null) {
      turns.push({ seq: turn.seq, factId: turn.factId, verdict: turn.verdict });
    }
  }
  return {
    state: record.outcome === "active" ? "on" : record.outcome,
    lang: session.lang,
    endReason: record.endReason,
    factIndex: session.factIndex,
    facts: session.facts.map((fact) => ({ factId: fact.factId, status: fact.status })),
    turns,
    insurance: session.signing?.insurance ?? null,
    canRevise: record.outcome === "changed" && record.endReason !== null && session.signing?.insurance === "not_chosen" && (await awaitsBranch(store, ref, nowMs)),
  };
}
