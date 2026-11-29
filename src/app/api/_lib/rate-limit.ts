import { getConfig } from "@/lib/config";

const WINDOW_MS = 60_000;
const MAX_TRACKED = 5000;

interface Limits {
  perIp: number;
  global: number;
}

const LIMITS: Record<string, Limits> = {
  turn: { perIp: 30, global: 300 },
  tts: { perIp: 40, global: 300 },
  session: { perIp: 20, global: 200 },
  release: { perIp: 20, global: 200 },
  ask: { perIp: 30, global: 300 },
  // Each call opens a paid voice session, so this is the tightest bucket.
  realtime: { perIp: 10, global: 60 },
};

const hits = new Map<string, number[]>();

/**
 * The last x-forwarded-for hop is the one our own proxy appended; earlier
 * values are client-controlled and would let one caller mint unlimited keys.
 * With no proxy in front (the plain container) every such header is the
 * caller's own, so none is believed and only the global limit applies.
 */
export function clientIp(request: Request): string {
  if (!getConfig().serverless) {
    return "local";
  }
  const real = request.headers.get("x-real-ip")?.trim();
  if (real) {
    return real;
  }
  const hops = request.headers.get("x-forwarded-for")?.split(",") ?? [];
  return hops.at(-1)?.trim() || "local";
}

function record(key: string, now: number): number {
  const recent = (hits.get(key) ?? []).filter((t) => now - t < WINDOW_MS);
  recent.push(now);
  hits.set(key, recent);
  return recent.length;
}

/** Best effort and per-process; serverless instances do not share it. */
export function rateLimited(bucket: string, request: Request, now = Date.now()): boolean {
  const limits = LIMITS[bucket];
  if (!limits) {
    throw new Error(`No rate limit is defined for "${bucket}"`);
  }
  // Dropping the oldest keys, not all of them: clearing would hand every caller a fresh allowance.
  while (hits.size > MAX_TRACKED) {
    const oldest = hits.keys().next().value;
    if (oldest === undefined) {
      break;
    }
    hits.delete(oldest);
  }
  const perIp = record(`${bucket}:${clientIp(request)}`, now);
  const global = record(`${bucket}:*`, now);
  return perIp > limits.perIp || global > limits.global;
}

export function resetRateLimitsForTests(): void {
  hits.clear();
}
