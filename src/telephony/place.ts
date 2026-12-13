// A call the app asked for (R-TEL-15) and what the officer's screen may see of it (R-TEL-19).
// The number rung is the team's demonstration phone and nothing else, until numbers come
// from a lender's loan record. It is never written down: the proof keeps its masked form.

import { STORE_PREFIX, type Store } from "@/app/api/_lib/store";
import type { FactId, FactProgress, Lang, Verdict } from "@/core/types";
import type { CallOutcome } from "./call";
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

const askKey = (ref: string): string => `${STORE_PREFIX.call}ask:${ref}`;
const refKey = (ref: string): string => `${STORE_PREFIX.call}ref:${ref}`;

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

export async function placeCall(deps: PlaceDeps, ask: { sessionId: string; lang: Lang; ledgerHead: string }): Promise<Placed> {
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
  const today = await store.incr(`${STORE_PREFIX.call}lim:d:${now.slice(0, DAY_CHARS)}`, 2 * DAY_SEC);
  if (today > MAX_CALLS_PER_DAY) {
    return refused(HTTP_TOO_MANY, "no more calls today");
  }
  const ref = deps.newRef();
  const proof: CallAsk = { version: 1, ref, sessionId: ask.sessionId, lang: ask.lang, askedAt: now, ledgerHead: ask.ledgerHead, to: maskNumber(deps.demoPhone), sent: null };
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
  return (await store.get(refKey(ref))) === callId;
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
    return { state, lang: ask.lang, endReason: null, factIndex: 0, facts: [], turns: [] };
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
  };
}
