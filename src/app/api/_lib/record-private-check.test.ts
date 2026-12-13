import { expect, it } from "vitest";
import { SEED_LOAN } from "@/core/loan";
import { createSession } from "@/core/session";
import { readRecord, saveFinishedRecord } from "./record";
import { readPrivateCheck, savePrivateCheck } from "./record-private-check";
import { claimRelease } from "./record-release-proof";
import { memoryStore } from "./store";

const AT = "2026-12-13T12:00:00.000Z";
const LATER = "2026-12-13T12:01:00.000Z";

async function fixture() {
  const { state } = createSession(SEED_LOAN, "hi", "test-private-check", AT, "signing");
  const passed = { ...state, status: "passed" as const };
  const store = memoryStore();
  const record = await saveFinishedRecord(passed, { channel: "app" }, store);
  if (!record) throw new Error("Expected finished app record");
  return { store, record, passed };
}

it("R-TEL-34: a private referral is sealed once, tied to the release and keeps only the approved summary", async () => {
  const { store, record, passed } = await fixture();
  const refusal = { result: "referred" as const, step: "privacy" as const, raw: "must not leak" };
  await expect(savePrivateCheck(store, record, refusal, AT)).rejects.toThrow("verified released record");
  expect(await readPrivateCheck(store, record)).toBeNull();
  expect(await claimRelease(store, passed)).toBe(true);
  await Promise.all([savePrivateCheck(store, record, refusal, AT), savePrivateCheck(store, record, refusal, LATER)]);
  const saved = await readPrivateCheck(store, record);
  expect(saved).toEqual({ result: "referred", step: "privacy", at: expect.any(String), ref: expect.stringMatching(/^PC-[\w-]{16}$/u), desk: "non_sales" });
  const key = `case:private-check:${record.id}`;
  const file = await store.get(key);
  expect(file).not.toContain("must not leak");
  await expect(savePrivateCheck(store, record, { result: "confirmed" }, LATER)).rejects.toThrow("Different private check");
  expect(await readPrivateCheck(store, record)).toEqual(saved);
  expect(await readRecord(store, record.id)).toEqual(record);
  await store.set(key, String(file).replace("privacy", "still_wants"));
  await expect(readPrivateCheck(store, record)).rejects.toThrow("Invalid private check addendum");
});

it("R-TEL-34: a confirmed result creates no referral and a changed record cannot reopen it", async () => {
  const { store, record, passed } = await fixture();
  expect(await claimRelease(store, passed)).toBe(true);
  await expect(savePrivateCheck(store, { ...record, outcome: "declined" }, { result: "confirmed" }, AT)).rejects.toThrow("verified released record");
  await savePrivateCheck(store, record, { result: "confirmed" }, AT);
  expect(await readPrivateCheck(store, record)).toEqual({ result: "confirmed", at: AT });
  const other = await saveFinishedRecord({ ...passed, id: "another-check" }, { channel: "app" }, store);
  if (!other) throw new Error("Expected another app record");
  const entry = await store.get(`case:private-check:${record.id}`);
  if (!entry) throw new Error("Expected saved private check entry");
  await store.set(`case:private-check:${other.id}`, entry);
  await expect(readPrivateCheck(store, other)).rejects.toThrow("Invalid private check addendum");
});
