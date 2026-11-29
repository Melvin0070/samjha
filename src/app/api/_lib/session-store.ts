import type { TurnLines } from "@/core/call-watch";
import { ledgerHead } from "@/core/ledger";
import type { SessionState } from "@/core/types";

// A signed token is stateless, so an old one would roll back failures, coaching
// flags or branch review, and a passed one would release again. This remembers
// the latest head per session. It is per-process: after a restart or on another
// serverless instance the id is unknown and the token is accepted unchecked.

/** The live call a session is on, as this process last opened it. */
export interface CallRef {
  callId: string;
  watchUntil: number;
}

interface Entry {
  head: string;
  /** Undefined when this process never opened a call for the session; null when it opened one with no watch. */
  call?: CallRef | null;
  /** The newest lines handed to the voice, so a call opened while a turn commits starts from them. */
  lines?: TurnLines;
}

const MAX_SESSIONS = 5000;
/**
 * Released ids are kept apart from the heads: they are tiny, and losing one to
 * eviction would let that session release again. Bounded only so memory is.
 */
const MAX_RELEASED = 200_000;
const globalStore = globalThis as { __samjhaSessions?: Map<string, Entry>; __samjhaReleased?: Set<string> };

function store(): Map<string, Entry> {
  globalStore.__samjhaSessions ??= new Map();
  return globalStore.__samjhaSessions;
}

function released(): Set<string> {
  globalStore.__samjhaReleased ??= new Set();
  return globalStore.__samjhaReleased;
}

function dropOldest<K>(keys: { keys(): Iterator<K>; delete(key: K): boolean; size: number }, max: number): void {
  while (keys.size > max) {
    const oldest = keys.keys().next();
    if (oldest.done) {
      return;
    }
    keys.delete(oldest.value);
  }
}

function put(id: string, entry: Entry): void {
  const sessions = store();
  sessions.delete(id);
  sessions.set(id, entry);
  dropOldest(sessions, MAX_SESSIONS);
}

export function registerSession(state: SessionState): void {
  put(state.id, { head: ledgerHead(state.ledger) });
}

/** True when this process holds the session's latest head, so a stale token can be told apart. */
export function isKnown(id: string): boolean {
  return store().has(id);
}

/** True when the id is known and this token is not the latest state. */
export function isStale(state: SessionState): boolean {
  const entry = store().get(state.id);
  return entry !== undefined && entry.head !== ledgerHead(state.ledger);
}

/**
 * Moves the head forward only if `previous` is still the latest, so two
 * concurrent turns on one token cannot both win.
 */
export function advance(previous: SessionState, next: SessionState): boolean {
  const entry = store().get(previous.id);
  if (entry && entry.head !== ledgerHead(previous.ledger)) {
    return false;
  }
  put(previous.id, { ...entry, head: ledgerHead(next.ledger) });
  return true;
}

/** Returns false when this session was already released. */
export function markReleased(state: SessionState): boolean {
  const ids = released();
  if (ids.has(state.id)) {
    return false;
  }
  ids.add(state.id);
  dropOldest(ids, MAX_RELEASED);
  return true;
}

// R-GUARD-8: the call id also travels in the token, but a token re-issued by
// /api/realtime races a turn committed meanwhile, and the browser keeps the
// turn's token. The process that opened the call remembers it here, so the next
// turn still finds the call.

export function setCall(state: SessionState, call: CallRef | null): void {
  const entry = store().get(state.id);
  put(state.id, { ...entry, head: entry?.head ?? ledgerHead(state.ledger), call });
}

/** The session's call: this process's record when it has one, else what the token says. */
export function currentCall(state: SessionState): CallRef | null {
  const call = store().get(state.id)?.call;
  if (call !== undefined) {
    return call;
  }
  return state.callId ? { callId: state.callId, watchUntil: state.callWatchUntil ?? 0 } : null;
}

/** Copies the session's current call into a state about to be signed. */
export function withCall(state: SessionState): SessionState {
  const next: SessionState = { ...state };
  delete next.callId;
  delete next.callWatchUntil;
  const call = currentCall(state);
  if (call) {
    next.callId = call.callId;
    next.callWatchUntil = call.watchUntil;
  }
  return next;
}

export function setLines(id: string, lines: TurnLines): void {
  const entry = store().get(id);
  if (entry) {
    entry.lines = lines;
  }
}

/** The newest lines handed over for this session, when this process wrote them. */
export function latestLines(id: string): TurnLines | null {
  return store().get(id)?.lines ?? null;
}

// A turn's response can be lost on the way back. The session has moved on by
// then, so the browser's token is stale for good. The last response is kept so
// that the same token, sent again, gets the same answer instead of a dead end.
// It changes nothing: the reply is the state the server already committed. Only
// the very same answer gets it; the same token with a different answer is a
// replay attempt and is refused like any stale token. The reply is kept from
// the moment of commit, still pending, so a retry that arrives while the first
// request is finishing waits for it rather than being refused.

interface LastTurn {
  fromHead: string;
  /** Fingerprint of the answer that was graded. */
  answer: string;
  reply: Promise<unknown>;
}

/** Each kept reply holds a whole session; a replay is only needed for the seconds a retry takes. */
const MAX_REMEMBERED_TURNS = 100;
const turnStore = globalThis as { __samjhaLastTurns?: Map<string, LastTurn> };

function lastTurns(): Map<string, LastTurn> {
  turnStore.__samjhaLastTurns ??= new Map();
  return turnStore.__samjhaLastTurns;
}

export function rememberTurn(previous: SessionState, answer: string, reply: Promise<unknown>): void {
  const turns = lastTurns();
  turns.delete(previous.id);
  turns.set(previous.id, { fromHead: ledgerHead(previous.ledger), answer, reply });
  dropOldest(turns, MAX_REMEMBERED_TURNS);
}

/** The response already given for this exact token and answer, when it was the last turn of its session. */
export function replayOf(state: SessionState, answer: string): Promise<unknown> | null {
  const last = lastTurns().get(state.id);
  const same = last !== undefined && last.fromHead === ledgerHead(state.ledger) && last.answer === answer;
  return same ? last.reply : null;
}

export function resetSessionsForTests(): void {
  store().clear();
  released().clear();
  lastTurns().clear();
}
