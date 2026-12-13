import type { FinishedRecord } from "@/app/api/_lib/record";
import { findReleasedDemoRecord } from "@/app/api/_lib/record-release-proof";
import { STORE_PREFIX, type Store } from "@/app/api/_lib/store";
import type { Lang } from "@/core/types";
import { placeCall, type Placed, type PlaceDeps } from "./place";

export const PRIVATE_CHECK_PREFIX = "private_";
const INVITE_TTL_SEC = 5 * 60;
const prefix = `${STORE_PREFIX.call}private-check:`;
const requestKey = (id: string) => `${prefix}request:${id}`;
const inviteKey = (ref: string) => `${prefix}invite:${ref}`;
const openedKey = (ref: string) => `${prefix}opened:${ref}`;

export async function placePrivateCheck(deps: PlaceDeps, recordId: string): Promise<Placed> {
  if (!deps.carrier || !deps.demoPhone) return { ok: false, status: 503, error: "phone unavailable" };
  const record = await findReleasedDemoRecord(deps.store, recordId);
  if (!record) return { ok: false, status: 409, error: "released demonstration required" };
  const ref = PRIVATE_CHECK_PREFIX + deps.newRef();
  const request = requestKey(record.id);
  if (!await deps.store.setIfAbsent(request, ref)) return { ok: false, status: 409, error: "private call already requested" };

  let possiblySent = false;
  const send: PlaceDeps["send"] = async (payload) => {
    possiblySent = true;
    possiblySent = await deps.send(payload);
    return possiblySent;
  };
  try {
    await deps.store.set(inviteKey(ref), record.id, INVITE_TTL_SEC);
    const placed = await placeCall({ ...deps, newRef: () => ref, send }, {
      lang: record.lang, sessionId: record.id, ledgerHead: record.head,
    });
    if (!placed.ok && possiblySent) return { ok: false, status: 409, error: "private call was not confirmed" };
    return placed;
  } finally {
    // A transport failure can follow acceptance. Keep the claim if ringing was possible.
    if (!possiblySent) await Promise.all([deps.store.del(inviteKey(ref)), deps.store.del(request)]);
  }
}

export async function loadUnopenedPrivateCheck(store: Store, ref: string, lang: Lang): Promise<FinishedRecord | null> {
  if (await store.get(openedKey(ref))) return null;
  const id = await store.get(inviteKey(ref));
  if (!id || await store.get(requestKey(id)) !== ref) return null;
  const record = await findReleasedDemoRecord(store, id);
  return record?.lang === lang ? record : null;
}

export async function openPrivateCheck(store: Store, ref: string): Promise<boolean> {
  return store.setIfAbsent(openedKey(ref), "1", INVITE_TTL_SEC);
}
