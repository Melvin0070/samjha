// Server-only. The one place state that outlives a request is kept (ADR 0009).
// Session state still travels in the signed token; this holds what a token cannot:
// finished records, cases, a call's state while it is on the line.

import { configuredRedis, StoreUnavailableError } from "./store-redis";

export { StoreUnavailableError };

export interface Store {
  get(key: string): Promise<string | null>;
  /** With no ttlSec the value stays until it is deleted. */
  set(key: string, value: string, ttlSec?: number): Promise<void>;
  /** True only for the caller that created the key. "Release once" and one-time tickets rest on this. */
  setIfAbsent(key: string, value: string, ttlSec?: number): Promise<boolean>;
  del(key: string): Promise<void>;
  /** Adds to the end of a list and returns its new length. */
  append(key: string, value: string): Promise<number>;
  /** Items from start to stop inclusive; a negative index counts from the end, as in Redis. */
  list(key: string, start?: number, stop?: number): Promise<string[]>;
  incr(key: string, ttlSec?: number): Promise<number>;
}

export type StoreKind = "memory" | "redis";

/** One prefix per owner, so two lanes never write the same key. */
export const STORE_PREFIX = {
  session: "sess:",
  record: "rec:",
  case: "case:",
  call: "call:",
  identity: "id:",
  limit: "lim:",
} as const;

const MS_PER_SEC = 1000;
// Bounded so a flood cannot grow the process; the oldest key goes first.
const MAX_KEYS = 20_000;
const MAX_RELEASE_CLAIMS = 20_000;

interface Entry {
  value: string | string[];
  expiresAt: number | null;
}

function expiry(now: number, ttlSec: number | undefined): number | null {
  return ttlSec === undefined ? null : now + ttlSec * MS_PER_SEC;
}

function slice(items: string[], start: number, stop: number): string[] {
  const from = start < 0 ? Math.max(items.length + start, 0) : start;
  const to = stop < 0 ? items.length + stop : stop;
  return items.slice(from, to + 1);
}

/** Forgets everything on restart and is seen by one process only. */
export function memoryStore(now: () => number = Date.now): Store {
  const entries = new Map<string, Entry>();
  // A signed token can be replayed indefinitely. Evicting a release claim would let it release again.
  const claims = new Map<string, Entry>();

  function live(key: string): Entry | null {
    const entry = claims.get(key) ?? entries.get(key);
    if (!entry) {
      return null;
    }
    if (entry.expiresAt !== null && entry.expiresAt <= now()) {
      entries.delete(key);
      return null;
    }
    return entry;
  }

  function put(key: string, entry: Entry): void {
    if (entry.expiresAt === null && key.startsWith(STORE_PREFIX.session) && key.endsWith(":released")) {
      if (!claims.has(key) && claims.size >= MAX_RELEASE_CLAIMS) throw new StoreUnavailableError();
      entries.delete(key);
      claims.set(key, entry);
      return;
    }
    claims.delete(key);
    entries.delete(key);
    entries.set(key, entry);
    while (entries.size > MAX_KEYS) {
      const oldest = entries.keys().next();
      if (oldest.done) {
        return;
      }
      entries.delete(oldest.value);
    }
  }

  return {
    get(key) {
      const entry = live(key);
      return Promise.resolve(entry && typeof entry.value === "string" ? entry.value : null);
    },
    async set(key, value, ttlSec) {
      put(key, { value, expiresAt: expiry(now(), ttlSec) });
    },
    async setIfAbsent(key, value, ttlSec) {
      if (live(key)) {
        return false;
      }
      put(key, { value, expiresAt: expiry(now(), ttlSec) });
      return true;
    },
    del(key) {
      claims.delete(key);
      entries.delete(key);
      return Promise.resolve();
    },
    append(key, value) {
      const entry = live(key);
      const items = entry && Array.isArray(entry.value) ? entry.value : [];
      items.push(value);
      put(key, { value: items, expiresAt: entry?.expiresAt ?? null });
      return Promise.resolve(items.length);
    },
    list(key, start = 0, stop = -1) {
      const entry = live(key);
      return Promise.resolve(entry && Array.isArray(entry.value) ? slice(entry.value, start, stop) : []);
    },
    incr(key, ttlSec) {
      const entry = live(key);
      const next = (entry && typeof entry.value === "string" ? Number(entry.value) || 0 : 0) + 1;
      // The window starts at the first count, so a busy key still expires.
      put(key, { value: String(next), expiresAt: entry ? entry.expiresAt : expiry(now(), ttlSec) });
      return Promise.resolve(next);
    },
  };
}

interface SelectedStore {
  store: Store;
  kind: StoreKind;
  endpoint: string | null;
}

const globalStore = globalThis as { __samjhaStore?: SelectedStore };

function selected(): SelectedStore {
  if (!globalStore.__samjhaStore) {
    const redis = configuredRedis();
    globalStore.__samjhaStore = redis
      ? { ...redis, kind: "redis" }
      : { store: memoryStore(), kind: "memory", endpoint: null };
  }
  return globalStore.__samjhaStore;
}

export function getStore(): Store {
  return selected().store;
}

export function storeKind(): StoreKind {
  return selected().kind;
}

export function storeEndpoint(): string | null {
  return selected().endpoint;
}

export async function probeStore(store: Store = getStore()): Promise<StoreKind> {
  try {
    await store.get("health:store");
    return storeKind();
  } catch {
    throw new StoreUnavailableError();
  }
}

export function resetStoreForTests(): void {
  globalStore.__samjhaStore = undefined;
}
