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
const PROOF_SEC = 30 * DAY_SEC;
// Carrier call IDs are nonempty. An empty binding retires a ring without naming a caller.
const RETIRED = "";
const DAY_CHARS = 10;
/** Past the ring time with no answer, the screen stops saying "ringing". */
const NO_ANSWER_MS = 75_000;
const HTTP_UNAVAILABLE = 503;
const HTTP_TOO_MANY = 429;
const HTTP_BAD = 400;
const HTTP_BAD_GATEWAY = 502;
const HTTP_CONFLICT = 409;
const HTTP_NOT_FOUND = 404;

const dailySlots = (iso: string): string[] => Array.from({ length: MAX_CALLS_PER_DAY },
  (_, slot) => `${STORE_PREFIX.call}lim:d:${iso.slice(0, DAY_CHARS)}:${slot}`);
const sessionSlots = (id: string): string[] => Array.from({ length: MAX_CALLS_PER_SESSION },
  (_, slot) => `${STORE_PREFIX.call}lim:s:${id}:${slot}`);

// Each slot has a single owner. A refusal can give back just that slot without
// racing another caller's increment or losing an accepted call to a rollback.
async function reserve(store: Store, slots: string[], ref: string, ttl: number): Promise<string | null> {
  for (const slot of slots) {
    if (await store.setIfAbsent(slot, ref, ttl)) return slot;
  }
  return null;
}

export async function callsRemaining(store: Store, nowMs: number): Promise<number> {
  const slots = dailySlots(new Date(nowMs).toISOString());
  const owners = await Promise.all(slots.map((key) => store.get(key)));
  return owners.filter((owner) => owner === null).length;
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
  /** R-TEL-35: the loan the asking session is on. */
  loanId?: string;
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
  /** False means an explicit refusal. Throw when the carrier may have accepted the request. */
  send: (request: PlivoRequest) => Promise<boolean>;
}

export type Placed = { ok: true; ref: string } | { ok: false; status: number; error: string };

const refused = (status: number, error: string): Placed => ({ ok: false, status, error });

export interface CallWanted {
  sessionId: string;
  lang: Lang;
  ledgerHead: string;
  flow?: "signing";
  loanId?: string;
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
  const ref = deps.newRef();
  const proof: CallAsk = { version: 1, ref, sessionId: ask.sessionId, lang: ask.lang, askedAt: now, ledgerHead: ask.ledgerHead, to: maskNumber(deps.demoPhone), sent: null, ...(ask.flow && { flow: ask.flow }), ...(ask.loanId && { loanId: ask.loanId }), ...(ask.revises && { revises: ask.revises }) };
  const request = callRequest({
    authId: carrier.authId,
    authToken: carrier.authToken,
    from: carrier.from,
    to: deps.demoPhone,
    answerUrl: `${deps.publicUrl}/tel/answer/${ask.lang}/${ref}`,
    hangupUrl: `${deps.publicUrl}/tel/hangup`,
  });
  const session = await reserve(store, sessionSlots(ask.sessionId), ref, PROOF_SEC);
  if (!session) return refused(HTTP_TOO_MANY, "this check has asked for all the calls it may");
  let day: string | null = null;
  let charged = false;
  try {
    day = await reserve(store, dailySlots(now), ref, 2 * DAY_SEC);
    if (!day) return refused(HTTP_TOO_MANY, "no more calls today");

    // A callback can arrive before the carrier answers the placement request.
    await store.set(askKey(ref), JSON.stringify(proof), PROOF_SEC);
    if (ask.revises) await store.set(revisedKey(ask.revises), ref, DAY_SEC);
    try {
      charged = await deps.send(request);
    } catch {
      // A timeout is not evidence that the phone did not ring. Keep the pending proof.
      charged = true;
      return refused(HTTP_BAD_GATEWAY, "the carrier did not confirm the call");
    }
    await store.set(askKey(ref), JSON.stringify({ ...proof, sent: charged }), PROOF_SEC);
    return charged ? { ok: true, ref } : refused(HTTP_BAD_GATEWAY, "the carrier did not take the call");
  } finally {
    if (!charged) await Promise.all([store.del(session), day && store.del(day)]);
  }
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
  const ask = await savedAsk(store, ref);
  if (!ask || ask.ref !== ref || !callId || ask.sent === false) return false;
  if (ask.revises && (await store.get(revisedKey(ask.revises))) !== ref) return false;
  const claimed = await store.setIfAbsent(refKey(ref), callId, DAY_SEC);
  if (!claimed && (await store.get(refKey(ref))) !== callId) return false;
  if (await store.setIfAbsent(ofKey(callId), ref, DAY_SEC)) return true;
  if ((await store.get(ofKey(callId))) === ref) return true;
  if (claimed) await store.del(refKey(ref));
  return false;
}

interface Opening {
  state: SessionState;
  say: SayItem[];
}

/** What a call is for: the check its request named, and the revised terms it opens on when it follows a refusal. */
export async function callPlan(store: Store, callId: string, expectedRef?: string): Promise<CallPlan | null> {
  const ref = await store.get(ofKey(callId));
  if (!ref || (expectedRef !== undefined && expectedRef !== ref)) return null;
  if ((await store.get(refKey(ref))) !== callId) return null;
  const ask = await savedAsk(store, ref);
  if (!ask || ask.ref !== ref || ask.sent === false) return null;
  if (!ask.revises) {
    return { flow: ask.flow, ...(ask.loanId && { loanId: ask.loanId }) };
  }
  if ((await store.get(revisedKey(ask.revises))) !== ref) return null;
  try {
    const raw = await store.get(openKey(ask.ref));
    if (raw) {
      const opening = JSON.parse(raw) as Opening | null;
      if (opening?.state?.signing?.insurance === "removed" && opening.state.loan?.insurancePremium === 0
        && Array.isArray(opening.say) && opening.say.length > 0) {
        return { flow: ask.flow, resume: opening };
      }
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
async function awaitsBranch(store: Store, ref: string, nowMs: number, retire = false): Promise<boolean> {
  const next = await store.get(revisedKey(ref));
  const ask = next ? await savedAsk(store, next) : null;
  if (!next || !ask) {
    return next === null;
  }
  const timedOut = nowMs - Date.parse(ask.askedAt) > NO_ANSWER_MS;
  if (ask.sent !== false && !timedOut) return false;
  const binding = await store.get(refKey(next));
  if (binding !== null) return binding === RETIRED;
  // A delayed answer and the branch retry race to claim the same binding. Only one may proceed.
  return !retire || store.setIfAbsent(refKey(next), RETIRED, DAY_SEC);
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
  const ref = deps.newRef();
  const lock = `${STORE_PREFIX.call}revising:${ask.ref}`;
  const conflict = refused(HTTP_CONFLICT, "the insurance was already removed for this call");
  // Claim before reading the previous ring. A delayed retry must never erase a newer one.
  if (!(await store.setIfAbsent(lock, ref, DAY_SEC))) return conflict;
  try {
    if (!(await awaitsBranch(store, ask.ref, deps.nowMs(), true))) return conflict;
    const opening: Opening = { state: revised.state, say: revised.say };
    await store.set(openKey(ref), JSON.stringify(opening), DAY_SEC);
    return await placeCall(
      { ...deps, newRef: () => ref },
      { sessionId: ask.sessionId, lang: ask.lang, ledgerHead: ask.ledgerHead, flow: "signing", revises: ask.ref },
    );
  } finally {
    await store.del(lock);
  }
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
  // The panel stops polling on "changed", so wait until it can offer the branch action.
  const closingRefusal = record.outcome === "changed" && record.endReason === null;
  return {
    state: record.outcome === "active" || closingRefusal ? "on" : record.outcome,
    lang: session.lang,
    endReason: record.endReason,
    factIndex: session.factIndex,
    facts: session.facts.map((fact) => ({ factId: fact.factId, status: fact.status })),
    turns,
    insurance: session.signing?.insurance ?? null,
    canRevise: record.outcome === "changed" && record.endReason !== null && session.signing?.insurance === "not_chosen" && (await awaitsBranch(store, ref, nowMs)),
  };
}
