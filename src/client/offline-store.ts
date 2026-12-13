import type { FactId } from "@/core/types";
import type { TurnInput } from "@/client/api";
import { newKey, seal, unseal } from "./offline-crypto";
import type { HeldAnswer } from "./offline-sync";

/** IndexedDB home of the sealed answers and the device key that seals them (R-OFF-4). */

const DB_NAME = "samjha-offline";
const DB_VERSION = 1;
const ANSWERS = "answers";
const KEYS = "keys";
const DEVICE_KEY = "device";

function done<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("IndexedDB request failed"));
  });
}

let dbPromise: Promise<IDBDatabase> | null = null;

function db(): Promise<IDBDatabase> {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      req.result.createObjectStore(ANSWERS, { keyPath: "id", autoIncrement: true });
      req.result.createObjectStore(KEYS);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("IndexedDB open failed"));
  });
  return dbPromise;
}

async function store(name: string, mode: IDBTransactionMode): Promise<IDBObjectStore> {
  return (await db()).transaction(name, mode).objectStore(name);
}

/** The CryptoKey is stored by structured clone, still non-extractable: never as raw bytes. */
async function deviceKey(): Promise<CryptoKey> {
  const existing = await done((await store(KEYS, "readonly")).get(DEVICE_KEY));
  if (existing instanceof CryptoKey) {
    return existing;
  }
  const key = await newKey();
  await done((await store(KEYS, "readwrite")).put(key, DEVICE_KEY));
  return key;
}

export async function holdAnswer(sessionId: string, factId: FactId, input: TurnInput): Promise<void> {
  const sealed = await seal(await deviceKey(), input);
  await done((await store(ANSWERS, "readwrite")).add({ sessionId, factId, sealed, heldAt: new Date().toISOString() }));
}

/** This session's held answers, oldest first. */
export async function heldFor(sessionId: string): Promise<HeldAnswer[]> {
  const all = (await done((await store(ANSWERS, "readonly")).getAll())) as HeldAnswer[];
  return all.filter((item) => item.sessionId === sessionId).sort((a, b) => a.id - b.id);
}

export async function openHeld(item: HeldAnswer): Promise<TurnInput> {
  return unseal(await deviceKey(), item.sealed);
}

export async function forgetHeld(id: number): Promise<void> {
  await done((await store(ANSWERS, "readwrite")).delete(id));
}
