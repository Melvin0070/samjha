import { ledgerHead } from "@/core/ledger";
import type { SessionState } from "@/core/types";

// A signed token is stateless, so an old one would roll back failures, coaching
// flags or branch review, and a passed one would release again. This remembers
// the latest head per session. It is per-process: after a restart or on another
// serverless instance the id is unknown and the token is accepted unchecked.

interface Entry {
  head: string;
  released: boolean;
}

const MAX_SESSIONS = 5000;
const globalStore = globalThis as { __samjhaSessions?: Map<string, Entry> };

function store(): Map<string, Entry> {
  globalStore.__samjhaSessions ??= new Map();
  return globalStore.__samjhaSessions;
}

function put(id: string, entry: Entry): void {
  const sessions = store();
  sessions.delete(id);
  sessions.set(id, entry);
  if (sessions.size > MAX_SESSIONS) {
    const oldest = sessions.keys().next().value;
    if (oldest !== undefined) {
      sessions.delete(oldest);
    }
  }
}

export function registerSession(state: SessionState): void {
  put(state.id, { head: ledgerHead(state.ledger), released: false });
}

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
  put(previous.id, { head: ledgerHead(next.ledger), released: entry?.released ?? false });
  return true;
}

/** Returns false when this session was already released. */
export function markReleased(state: SessionState): boolean {
  const entry = store().get(state.id);
  if (entry?.released) {
    return false;
  }
  put(state.id, { head: entry?.head ?? ledgerHead(state.ledger), released: true });
  return true;
}

// A turn's response can be lost on the way back. The session has moved on by
// then, so the browser's token is stale for good. The last response is kept so
// that the same token, sent again, gets the same answer instead of a dead end.
// It changes nothing: the reply is the state the server already committed. Only
// the very same answer gets it; the same token with a different answer is a
// replay attempt and is refused like any stale token.

interface LastTurn {
  fromHead: string;
  /** Fingerprint of the answer that was graded. */
  answer: string;
  body: unknown;
}

const MAX_REMEMBERED_TURNS = 300;
const turnStore = globalThis as { __samjhaLastTurns?: Map<string, LastTurn> };

function lastTurns(): Map<string, LastTurn> {
  turnStore.__samjhaLastTurns ??= new Map();
  return turnStore.__samjhaLastTurns;
}

export function rememberTurn(previous: SessionState, answer: string, body: unknown): void {
  const turns = lastTurns();
  turns.delete(previous.id);
  turns.set(previous.id, { fromHead: ledgerHead(previous.ledger), answer, body });
  if (turns.size > MAX_REMEMBERED_TURNS) {
    const oldest = turns.keys().next().value;
    if (oldest !== undefined) {
      turns.delete(oldest);
    }
  }
}

/** The response already given for this exact token and answer, when it was the last turn of its session. */
export function replayOf(state: SessionState, answer: string): unknown {
  const last = lastTurns().get(state.id);
  const same = last !== undefined && last.fromHead === ledgerHead(state.ledger) && last.answer === answer;
  return same ? last.body : null;
}

export function resetSessionsForTests(): void {
  store().clear();
  lastTurns().clear();
}
