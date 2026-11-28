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

export function resetSessionsForTests(): void {
  store().clear();
}
