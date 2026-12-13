import { createHash } from "node:crypto";
import { STORE_PREFIX, type Store } from "@/app/api/_lib/store";
import type { Lang } from "@/core/types";

const INDEX = `${STORE_PREFIX.call}officer-callbacks`;
const TTL_SEC = 30 * 24 * 60 * 60;
const CARRIER_REF = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i;

export interface OfficerCallback {
  ref: string;
  lang: Lang;
  askedAt: string;
}

function callbackKey(ref: string): string {
  const digest = createHash("sha256").update(ref).digest("hex");
  return `${STORE_PREFIX.call}officer-callback:${digest}`;
}

export async function bookOfficerCallback(store: Store, ref: string, lang: Lang, askedAt: string): Promise<void> {
  if (!CARRIER_REF.test(ref)) throw new Error("Invalid carrier call reference");
  const key = callbackKey(ref);
  if (await store.get(key)) return;
  // A failed second write leaves an empty index entry, which a retry can repair.
  await store.append(INDEX, key);
  await store.setIfAbsent(key, JSON.stringify({ ref, lang, askedAt } satisfies OfficerCallback), TTL_SEC);
}

export async function hasOfficerCallback(store: Store, ref: string): Promise<boolean> {
  return CARRIER_REF.test(ref) && (await store.get(callbackKey(ref))) !== null;
}

export async function listOfficerCallbacks(store: Store): Promise<OfficerCallback[]> {
  const keys = new Set(await store.list(INDEX));
  const values = await Promise.all([...keys].map((key) => store.get(key)));
  return values.flatMap((value) => value === null ? [] : [JSON.parse(value) as OfficerCallback])
    .sort((a, b) => b.askedAt.localeCompare(a.askedAt));
}
