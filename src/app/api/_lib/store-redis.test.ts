import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { getStore, memoryStore, probeStore, resetStoreForTests, storeEndpoint, storeKind, StoreUnavailableError } from "./store";

const ENDPOINT = "https://example.upstash.io";
const TOKEN = "sk-test";
const TTL_SEC = 60;
const MS_PER_SEC = 1000;
const CLAIM = "sess:test:released";
const PAIRS = [
  ["KV_REST_API_URL", "KV_REST_API_TOKEN"],
  ["UPSTASH_REDIS_REST_URL", "UPSTASH_REDIS_REST_TOKEN"],
] as const;

function configure(index = 0, url = ENDPOINT) {
  const [urlKey, tokenKey] = PAIRS[index];
  vi.stubEnv(urlKey, url);
  vi.stubEnv(tokenKey, TOKEN);
}

beforeEach(() => {
  resetStoreForTests();
  for (const key of PAIRS.flat()) vi.stubEnv(key, undefined);
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("Unexpected request")));
});

afterEach(() => {
  resetStoreForTests();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it("R-STORE-1, R-STORE-3: only a keyless setup selects memory, and either complete pair selects Redis", async () => {
  expect(await probeStore()).toBe("memory");
  expect(storeEndpoint()).toBeNull();
  expect(fetch).not.toHaveBeenCalled();
  for (const index of [1, 0]) {
    resetStoreForTests();
    configure(index, index === 0 ? ENDPOINT + "/" : "https://second.example");
    vi.mocked(fetch).mockResolvedValueOnce(Response.json({ result: null }));
    expect(await probeStore()).toBe("redis");
    expect(storeEndpoint()).toBe(index === 0 ? ENDPOINT : "https://second.example");
    expect(getStore()).toBe(getStore());
  }
});

it("R-STORE-3, R-STORE-4: missing halves or unsafe origins fail closed with no outbound request", async () => {
  for (const key of PAIRS.flat()) {
    vi.stubEnv(key, key.endsWith("_URL") ? ENDPOINT : TOKEN);
    expect(storeKind()).toBe("redis");
    await expect(getStore().setIfAbsent(CLAIM, "1")).rejects.toBeInstanceOf(StoreUnavailableError);
    vi.stubEnv(key, undefined);
    resetStoreForTests();
  }
  configure();
  vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", TOKEN);
  await expect(probeStore()).rejects.toBeInstanceOf(StoreUnavailableError);
  vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", undefined);
  for (const invalid of ["bad url", "http://example.invalid", "https://test@example.invalid", ENDPOINT + "/?token=private"]) {
    resetStoreForTests();
    configure(0, invalid);
    await expect(probeStore()).rejects.toBeInstanceOf(StoreUnavailableError);
  }
  expect(fetch).not.toHaveBeenCalled();
});

it("R-STORE-2, R-STORE-3: two fresh instances share one atomic release claim via the authenticated REST body", async () => {
  configure();
  const request = vi.mocked(fetch);
  request.mockResolvedValueOnce(Response.json({ result: "OK" })).mockResolvedValueOnce(Response.json({ result: null }));
  expect(await getStore().setIfAbsent(CLAIM, "1")).toBe(true);
  resetStoreForTests();
  expect(await getStore().setIfAbsent(CLAIM, "1")).toBe(false);
  for (const [url, init] of request.mock.calls) {
    expect(url).toBe(ENDPOINT);
    expect(init).toMatchObject({
      method: "POST", cache: "no-store", redirect: "error", body: JSON.stringify(["SET", CLAIM, "1", "NX"]),
    });
    expect(new Headers(init?.headers).get("authorization")).toBe(`Bearer ${TOKEN}`);
  }
});

it("R-STORE-2, R-STORE-3: strings, deletion, TTL, negative list offsets and atomic fixed-window counters use Redis", async () => {
  configure();
  let now = 0;
  const fake = memoryStore(() => now);
  const request = vi.mocked(fetch).mockImplementation(async (_, init) => {
    const [command, key, ...args] = JSON.parse(String(init?.body));
    switch (command) {
      case "GET": return Response.json({ result: await fake.get(key) });
      case "DEL": await fake.del(key); return Response.json({ result: 1 });
      case "SET": {
        const ttl = args.includes("EX") ? args.at(-1) : undefined;
        if (args.includes("NX")) return Response.json({ result: await fake.setIfAbsent(key, args[0], ttl) ? "OK" : null });
        await fake.set(key, args[0], ttl);
        return Response.json({ result: "OK" });
      }
      case "RPUSH": return Response.json({ result: await fake.append(key, args[0]) });
      case "LRANGE": return Response.json({ result: await fake.list(key, args[0], args[1]) });
      case "INCR": return Response.json({ result: await fake.incr(key) });
      case "EVAL": return Response.json({ result: await fake.incr(args[1], args[2]) });
      default: throw new Error("Unexpected command");
    }
  });
  const store = getStore();
  expect(await store.get("missing")).toBeNull();
  expect(await store.list("records")).toEqual([]);
  await store.set("session", "state", TTL_SEC);
  expect(await store.get("session")).toBe("state");
  await store.set("plain", "value");
  await store.del("plain");
  expect(await store.get("plain")).toBeNull();
  expect(await store.append("records", "a")).toBe(1);
  expect(await store.append("records", "b")).toBe(2);
  expect(await store.list("records", -1)).toEqual(["b"]);
  expect(await store.setIfAbsent("ticket", "1", TTL_SEC)).toBe(true);
  expect(await store.setIfAbsent("ticket", "1", TTL_SEC)).toBe(false);
  expect(await store.incr("counter")).toBe(1);
  expect(await store.incr("window", TTL_SEC)).toBe(1);
  now += (TTL_SEC - 1) * MS_PER_SEC;
  expect(await store.incr("window", TTL_SEC)).toBe(2);
  now += MS_PER_SEC;
  expect(await store.incr("window", TTL_SEC)).toBe(1);
  expect(await store.setIfAbsent("ticket", "1", TTL_SEC)).toBe(true);
  expect(await store.get("session")).toBeNull();
  const commands = request.mock.calls.map(([, init]) => JSON.parse(String(init?.body)));
  expect(commands).toContainEqual(["SET", "ticket", "1", "NX", "EX", TTL_SEC]);
  expect(commands).toContainEqual(["LRANGE", "records", -1, -1]);
  expect(commands).toContainEqual(["EVAL", expect.stringContaining("INCR"), 1, "window", TTL_SEC]);
  expect(commands).toContainEqual(["INCR", "counter"]);
});

it("R-STORE-4: no retry or fallback on an ambiguous write, HTTP error, invalid JSON or unexpected result", async () => {
  configure();
  const request = vi.mocked(fetch);
  const store = getStore();
  request.mockRejectedValueOnce(new Error(TOKEN));
  await expect(store.setIfAbsent(CLAIM, "1")).rejects.toMatchObject({ name: "StoreUnavailableError", message: "store unavailable" });
  expect(request).toHaveBeenCalledTimes(1);
  for (const response of [
    Response.json({ result: "OK" }, { status: 401 }), Response.json({ error: TOKEN }, { status: 500 }),
    Response.json({ error: TOKEN }), Response.json({ error: TOKEN, result: "OK" }), new Response("broken"),
    Response.json({}), Response.json({ result: false }),
  ]) {
    request.mockResolvedValueOnce(response);
    await expect(store.setIfAbsent(CLAIM, "1")).rejects.toBeInstanceOf(StoreUnavailableError);
  }
  request.mockResolvedValueOnce(Response.json({ result: null }));
  expect(await getStore().setIfAbsent(CLAIM, "1")).toBe(false);
  expect(storeKind()).toBe("redis");
});

it("R-STORE-4: ignores neither missing confirmations nor malformed values", async () => {
  configure();
  const store = getStore();
  for (const operation of [
    () => store.get("k"), () => store.set("k", "v"), () => store.incr("k"),
    () => store.del("k"), () => store.append("k", "v"), () => store.list("k"),
  ]) {
    vi.mocked(fetch).mockResolvedValueOnce(Response.json({ result: [null] }));
    await expect(operation()).rejects.toBeInstanceOf(StoreUnavailableError);
  }
});

it("R-STORE-4: a stalled request is aborted at its deadline and never switches to memory", async () => {
  configure();
  vi.useFakeTimers();
  const request = vi.mocked(fetch).mockImplementation(() => new Promise(() => {}));
  const failure = expect(probeStore()).rejects.toBeInstanceOf(StoreUnavailableError);
  await vi.advanceTimersByTimeAsync(2_000);
  await failure;
  expect(request.mock.calls[0][1]?.signal?.aborted).toBe(true);
  expect(request).toHaveBeenCalledTimes(1);
  expect(storeKind()).toBe("redis");
});

it("R-STORE-4: the same deadline covers a response whose headers arrived but body never completed", async () => {
  configure();
  vi.useFakeTimers();
  const response = Response.json({ result: "OK" });
  vi.spyOn(response, "json").mockImplementation(() => new Promise(() => {}));
  const request = vi.mocked(fetch).mockResolvedValue(response);
  const failure = expect(getStore().setIfAbsent(CLAIM, "1")).rejects.toBeInstanceOf(StoreUnavailableError);
  await vi.advanceTimersByTimeAsync(2_000);
  await failure;
  expect(request.mock.calls[0][1]?.signal?.aborted).toBe(true);
  expect(request).toHaveBeenCalledTimes(1);
});

it("R-STORE-2, R-STORE-4: invalid expiry cannot write a permanent key or counter", async () => {
  configure();
  const store = getStore();
  for (const ttl of [0, -1, 1.5, Number.NaN]) {
    await expect(store.set("k", "value", ttl)).rejects.toBeInstanceOf(StoreUnavailableError);
    await expect(store.setIfAbsent("k", "value", ttl)).rejects.toBeInstanceOf(StoreUnavailableError);
    await expect(store.incr("k", ttl)).rejects.toBeInstanceOf(StoreUnavailableError);
  }
  expect(fetch).not.toHaveBeenCalled();
});
