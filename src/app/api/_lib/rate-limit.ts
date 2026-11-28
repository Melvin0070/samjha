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
  // Each call opens a paid voice session, so this is the tightest bucket.
  realtime: { perIp: 10, global: 60 },
};

const hits = new Map<string, number[]>();

/**
 * The last x-forwarded-for hop is the one our own proxy appended; earlier
 * values are client-controlled and would let one caller mint unlimited keys.
 */
export function clientIp(request: Request): string {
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
  if (hits.size > MAX_TRACKED) {
    hits.clear();
  }
  const perIp = record(`${bucket}:${clientIp(request)}`, now);
  const global = record(`${bucket}:*`, now);
  return perIp > limits.perIp || global > limits.global;
}

export function resetRateLimitsForTests(): void {
  hits.clear();
}
