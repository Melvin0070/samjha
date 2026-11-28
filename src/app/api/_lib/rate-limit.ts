const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 30;
const MAX_TRACKED = 5000;

const hits = new Map<string, number[]>();

export function clientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  return forwarded?.split(",")[0].trim() || "local";
}

/** Best effort and per-process; serverless instances do not share it. */
export function rateLimited(bucket: string, request: Request, now = Date.now()): boolean {
  const key = `${bucket}:${clientIp(request)}`;
  const recent = (hits.get(key) ?? []).filter((t) => now - t < WINDOW_MS);
  recent.push(now);
  hits.set(key, recent);
  if (hits.size > MAX_TRACKED) {
    hits.clear();
  }
  return recent.length > MAX_PER_WINDOW;
}
