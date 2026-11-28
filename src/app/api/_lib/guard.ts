export function jsonError(error: string, status: number, layer?: string): Response {
  return Response.json(layer ? { error, layer } : { error }, { status });
}

/** An unexpected throw must never leak detail or produce an empty 500. */
export function guarded<A extends unknown[]>(
  handler: (...args: A) => Promise<Response>,
): (...args: A) => Promise<Response> {
  return async (...args) => {
    try {
      return await handler(...args);
    } catch {
      return jsonError("internal error", 500);
    }
  };
}

// A session token carries the whole ledger and grows with every turn.
export const MAX_JSON_BYTES = 512 * 1024;
export const MAX_TURN_BYTES = 3 * 1024 * 1024;

export function declaredTooLarge(request: Request, max: number): boolean {
  const length = Number(request.headers.get("content-length"));
  return Number.isFinite(length) && length > max;
}

/** Reads a JSON object body; returns a Response on any problem. */
export async function readJsonObject(
  request: Request,
): Promise<Record<string, unknown> | Response> {
  if (declaredTooLarge(request, MAX_JSON_BYTES)) {
    return jsonError("body too large", 413);
  }
  const raw = await request.text();
  if (raw.length > MAX_JSON_BYTES) {
    return jsonError("body too large", 413);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return jsonError("invalid json", 400);
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return jsonError("expected a json object", 400);
  }
  return parsed as Record<string, unknown>;
}
