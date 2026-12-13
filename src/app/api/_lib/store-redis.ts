import type { Store } from "./store";

const REQUEST_TIMEOUT_MS = 1_500;
const HTTP_OK = 200;
const INVALID_TOKEN = /\s/u;

// The window starts on creation. A second INCR must not extend the deadline,
// and a dropped HTTP response must never strand a counter without its expiry.
const INCREMENT_WINDOW = `
if redis.call("SET", KEYS[1], "1", "NX", "EX", ARGV[1]) then return 1 end
return redis.call("INCR", KEYS[1])
`;

export class StoreUnavailableError extends Error {
  constructor() {
    super("store unavailable");
    this.name = "StoreUnavailableError";
  }
}

type Command = (string | number)[];

function ttl(seconds: number): number {
  if (!Number.isSafeInteger(seconds) || seconds <= 0) throw new StoreUnavailableError();
  return seconds;
}

function origin(endpoint: string): string | null {
  const url = URL.parse(endpoint);
  if (!url || url.protocol !== "https:" || url.pathname !== "/" || url.username || url.password || url.search || url.hash) {
    return null;
  }
  return url.origin;
}

export function redisStore(endpoint: string, token: string, request: typeof fetch = fetch): Store {
  const url = origin(endpoint);
  async function command(args: Command): Promise<unknown> {
    if (!url || !token || INVALID_TOKEN.test(token)) throw new StoreUnavailableError();
    const controller = new AbortController();
    const timeout = Promise.withResolvers<never>();
    const timer = setTimeout(() => {
      controller.abort();
      timeout.reject(new StoreUnavailableError());
    }, REQUEST_TIMEOUT_MS);
    try {
      // Never replay a command after a transport error. It may already have committed.
      const response = await Promise.race([timeout.promise, request(url, {
        method: "POST", cache: "no-store", redirect: "error", signal: controller.signal,
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify(args),
      })]);
      if (response.status !== HTTP_OK || response.redirected) throw new StoreUnavailableError();
      const body: unknown = await Promise.race([timeout.promise, response.json()]);
      if (!body || typeof body !== "object" || !("result" in body) || "error" in body) throw new StoreUnavailableError();
      return body.result;
    } catch {
      // Neither network exceptions nor provider messages are safe diagnostics.
      throw new StoreUnavailableError();
    } finally {
      clearTimeout(timer);
    }
  }

  async function write(key: string, value: string, once: boolean, seconds?: number): Promise<boolean> {
    const args: Command = ["SET", key, value];
    if (once) args.push("NX");
    if (seconds !== undefined) args.push("EX", ttl(seconds));
    const result = await command(args);
    if (once && result === null) return false;
    if (result !== "OK") throw new StoreUnavailableError();
    return true;
  }

  return {
    async get(key) {
      const result = await command(["GET", key]);
      if (result === null || typeof result === "string") return result;
      throw new StoreUnavailableError();
    },
    async set(key, value, ttlSec) {
      await write(key, value, false, ttlSec);
    },
    setIfAbsent: (key, value, ttlSec) => write(key, value, true, ttlSec),
    async del(key) {
      const result = await command(["DEL", key]);
      if (result !== 0 && result !== 1) throw new StoreUnavailableError();
    },
    async append(key, value) {
      const result = await command(["RPUSH", key, value]);
      if (typeof result !== "number" || !Number.isSafeInteger(result) || result < 1) throw new StoreUnavailableError();
      return result;
    },
    async list(key, start = 0, stop = -1) {
      const result = await command(["LRANGE", key, start, stop]);
      if (!Array.isArray(result) || !result.every((item) => typeof item === "string")) throw new StoreUnavailableError();
      return result;
    },
    async incr(key, ttlSec) {
      const result = ttlSec === undefined
        ? await command(["INCR", key])
        : await command(["EVAL", INCREMENT_WINDOW, 1, key, ttl(ttlSec)]);
      if (typeof result !== "number" || !Number.isSafeInteger(result)) throw new StoreUnavailableError();
      return result;
    },
  };
}

export function configuredRedis(): { endpoint: string | null; store: Store } | null {
  const env = process.env;
  const pairs = [
    [env.KV_REST_API_URL, env.KV_REST_API_TOKEN],
    [env.UPSTASH_REDIS_REST_URL, env.UPSTASH_REDIS_REST_TOKEN],
  ].map(([url, token]) => ({ url: url?.trim() ?? "", token: token?.trim() ?? "" }))
    .filter(({ url, token }) => url || token);
  if (pairs.length === 0) return null;
  // An incomplete pair is a broken Redis deployment, even if another pair exists.
  if (pairs.some(({ url, token }) => !origin(url) || !token || INVALID_TOKEN.test(token))) {
    return { endpoint: null, store: redisStore("", "") };
  }
  const { url, token } = pairs[0];
  return { endpoint: origin(url), store: redisStore(url, token) };
}
