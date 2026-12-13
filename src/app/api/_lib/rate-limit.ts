import { getConfig } from "@/lib/config";

const WINDOW_MS = 60_000;
const MAX_TRACKED = 5000;

interface Limits {
  perClient: number;
  global: number;
}

const LIMITS: Record<string, Limits> = {
  turn: { perClient: 30, global: 300 },
  tts: { perClient: 40, global: 300 },
  session: { perClient: 20, global: 200 },
  release: { perClient: 20, global: 200 },
  revise: { perClient: 5, global: 100 },
  ask: { perClient: 30, global: 300 },
  // No session to charge it to, and a spoken answer runs the recognisers.
  need: { perClient: 30, global: 150 },
  followup: { perClient: 20, global: 100 },
  cases: { perClient: 30, global: 300 },
  // Each call opens a paid voice session, so this is the tightest bucket.
  realtime: { perClient: 10, global: 60 },
};

const hits = new Map<string, number[]>();

/**
 * The last x-forwarded-for hop is the one our own proxy appended; earlier
 * values are client-controlled and would let one caller mint unlimited keys.
 * With no proxy in front (the plain container) every such header is the
 * caller's own, so none is believed: null, and only the global limit applies.
 * A shared "unknown" key would instead hold every caller to one caller's limit.
 */
export function clientIp(request: Request): string | null {
  if (!getConfig().serverless) {
    return null;
  }
  const real = request.headers.get("x-real-ip")?.trim();
  if (real) {
    return real;
  }
  const hops = request.headers.get("x-forwarded-for")?.split(",") ?? [];
  return hops.at(-1)?.trim() || null;
}

function record(key: string, now: number): number {
  const recent = (hits.get(key) ?? []).filter((t) => now - t < WINDOW_MS);
  recent.push(now);
  hits.set(key, recent);
  return recent.length;
}

/**
 * Best effort and per-process; serverless instances do not share it. A route
 * that has verified a session token passes its id, so each check is limited on
 * its own rather than by an address many borrowers may share.
 */
export function rateLimited(bucket: string, request: Request, sessionId?: string, now = Date.now()): boolean {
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
  const ip = clientIp(request);
  let client: string | null = null;
  if (sessionId) {
    client = `session:${sessionId}`;
  } else if (ip) {
    client = `ip:${ip}`;
  }
  const perClient = client ? record(`${bucket}:${client}`, now) : 0;
  const global = record(`${bucket}:*`, now);
  return perClient > limits.perClient || global > limits.global;
}

export function resetRateLimitsForTests(): void {
  hits.clear();
}
