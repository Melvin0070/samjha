import { SEED_LOAN } from "@/core/loan";
import type { SessionState } from "@/core/types";
import { buildFinishedRecord, readRecord, type FinishedRecord } from "./record";
import { STORE_PREFIX, type Store } from "./store";

const RECORD_ID = /^[\w-]{43}$/u;
const RELEASE_KEY = /^sess:[\w-]+:released$/u;
const WITHOUT_PROOF = "1";
const lookupKey = (id: string) => `${STORE_PREFIX.record}release-lookup:${id}`;
const recordClaim = (record: FinishedRecord) => `record:${record.id}:${record.seal}`;

function supportsPrivateDemo(state: SessionState): boolean {
  if (state.status !== "passed" || !state.signing) return false;
  const revision = state.signing.revision;
  const loanId = revision === 0 ? SEED_LOAN.id : `${SEED_LOAN.id}-r${revision}`;
  return state.loan.id === loanId;
}

export async function claimRelease(store: Store, state: SessionState): Promise<boolean> {
  const key = `${STORE_PREFIX.session}${state.id}:released`;
  if (!supportsPrivateDemo(state)) return store.setIfAbsent(key, WITHOUT_PROOF);
  if (await store.get(key) !== null) return false;
  const expected = buildFinishedRecord(state, { channel: "app" });
  const record = expected && await readRecord(store, expected.id);
  if (!record || record.seal !== expected?.seal) return store.setIfAbsent(key, WITHOUT_PROOF);

  const lookup = lookupKey(record.id);
  // Writing this before the owning claim avoids a release that cannot be attributed after a partial write.
  if (!await store.setIfAbsent(lookup, key) && await store.get(lookup) !== key) {
    throw new Error("Release lookup unavailable");
  }
  return store.setIfAbsent(key, recordClaim(record));
}

export async function findReleasedDemoRecord(store: Store, id: string): Promise<FinishedRecord | null> {
  if (!RECORD_ID.test(id)) return null;
  const record = await readRecord(store, id);
  if (!record || record.channel !== "app" || record.seeded || !record.demo || record.outcome !== "passed") return null;
  const key = await store.get(lookupKey(id));
  if (!key || !RELEASE_KEY.test(key) || await store.get(key) !== recordClaim(record)) return null;
  return record;
}
