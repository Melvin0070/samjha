import { expect, it, vi } from "vitest";
import { memoryStore } from "@/app/api/_lib/store";
import { bookOfficerCallback, hasOfficerCallback, listOfficerCallbacks } from "./officer-callbacks";

const REF = "3f1fdc70-3602-4dcf-badb-97a54eff38a1";
const START = Date.parse("2026-12-13T05:00:00.000Z");
const DAY_MS = 24 * 60 * 60 * 1000;

it("R-TEL-30: retries and racing keys leave one readable request with its original metadata until expiry", async () => {
  let now = START;
  const store = memoryStore(() => now);
  const ask = () => bookOfficerCallback(store, REF, "bho", new Date(now).toISOString());
  const save = vi.spyOn(store, "setIfAbsent").mockRejectedValueOnce(new Error("unavailable"));
  await expect(ask()).rejects.toThrow("unavailable");
  expect(await listOfficerCallbacks(store)).toEqual([]);
  await Promise.all([ask(), ask()]);
  now += DAY_MS;
  await ask();
  expect(await hasOfficerCallback(store, REF)).toBe(true);
  expect(await listOfficerCallbacks(store)).toEqual([{ ref: REF, lang: "bho", askedAt: new Date(START).toISOString() }]);
  expect(save).toHaveBeenCalledTimes(3);
  now += 29 * DAY_MS;
  expect(await hasOfficerCallback(store, REF)).toBe(false);
  expect(await listOfficerCallbacks(store)).toEqual([]);
});
