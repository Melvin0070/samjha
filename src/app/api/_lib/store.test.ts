import { afterEach, describe, expect, it } from "vitest";
import { getStore, memoryStore, resetStoreForTests, storeKind } from "./store";

const TTL_SEC = 60;
const MS_PER_SEC = 1000;

function clock(): { now: () => number; advance: (sec: number) => void } {
  let at = 1_000_000;
  return {
    now: () => at,
    advance: (sec) => {
      at += sec * MS_PER_SEC;
    },
  };
}

afterEach(() => {
  resetStoreForTests();
});

describe("store with no key set (R-STORE-1)", () => {
  it("R-STORE-1: gives a working in-memory store and does not throw at startup", async () => {
    const store = getStore();
    await store.set("rec:1", "sealed");
    expect(await store.get("rec:1")).toBe("sealed");
    expect(storeKind()).toBe("memory");
  });

  it("R-STORE-1: every caller in the process sees the same store", async () => {
    await getStore().set("case:7", "open");
    expect(await getStore().get("case:7")).toBe("open");
  });

  it("R-STORE-1: a missing key reads as null and a missing list as empty", async () => {
    const store = memoryStore();
    expect(await store.get("nope")).toBeNull();
    expect(await store.list("nope")).toEqual([]);
  });
});

describe("time to live and create-once (R-STORE-2)", () => {
  it("R-STORE-2: a value written with a time to live is gone when it ends", async () => {
    const time = clock();
    const store = memoryStore(time.now);
    await store.set("call:abc", "state", TTL_SEC);
    time.advance(TTL_SEC - 1);
    expect(await store.get("call:abc")).toBe("state");
    time.advance(1);
    expect(await store.get("call:abc")).toBeNull();
  });

  it("R-STORE-2: a key can be created once, so one release and one ticket", async () => {
    const store = memoryStore();
    expect(await store.setIfAbsent("sess:s1:released", "1")).toBe(true);
    expect(await store.setIfAbsent("sess:s1:released", "1")).toBe(false);
    expect(await store.get("sess:s1:released")).toBe("1");
  });

  it("R-STORE-2: a create-once key can be made again after it expires", async () => {
    const time = clock();
    const store = memoryStore(time.now);
    expect(await store.setIfAbsent("call:ticket", "t", TTL_SEC)).toBe(true);
    time.advance(TTL_SEC);
    expect(await store.setIfAbsent("call:ticket", "t", TTL_SEC)).toBe(true);
  });

  it("R-STORE-2: a list keeps its order and can be read from either end", async () => {
    const store = memoryStore();
    await store.append("rec:branch:patna", "a");
    await store.append("rec:branch:patna", "b");
    expect(await store.append("rec:branch:patna", "c")).toBe(3);
    expect(await store.list("rec:branch:patna")).toEqual(["a", "b", "c"]);
    expect(await store.list("rec:branch:patna", -2)).toEqual(["b", "c"]);
    expect(await store.list("rec:branch:patna", 0, 0)).toEqual(["a"]);
  });

  it("R-STORE-2: a counter starts its window at the first count", async () => {
    const time = clock();
    const store = memoryStore(time.now);
    expect(await store.incr("lim:call:1", TTL_SEC)).toBe(1);
    time.advance(TTL_SEC - 1);
    expect(await store.incr("lim:call:1", TTL_SEC)).toBe(2);
    time.advance(1);
    expect(await store.incr("lim:call:1", TTL_SEC)).toBe(1);
  });

  it("R-STORE-2: a deleted key is gone", async () => {
    const store = memoryStore();
    await store.set("id:ref", "photo");
    await store.del("id:ref");
    expect(await store.get("id:ref")).toBeNull();
  });
});

it("R-STORE-5: release claims survive unrelated cache eviction and full claim capacity fails closed", async () => {
  const capacity = 20_000;
  const store = memoryStore();
  const first = "sess:first:released";
  expect(await store.setIfAbsent(first, "1")).toBe(true);
  for (let i = 0; i < capacity; i += 1) await store.set(`call:${i}`, "temporary");
  expect(await store.setIfAbsent(first, "1")).toBe(false);
  for (let i = 1; i < capacity; i += 1) await store.setIfAbsent(`sess:${i}:released`, "1");
  await expect(store.setIfAbsent("sess:overflow:released", "1")).rejects.toThrow("store unavailable");
  expect(await store.get(first)).toBe("1");
  expect(await store.setIfAbsent(first, "1")).toBe(false);
});
