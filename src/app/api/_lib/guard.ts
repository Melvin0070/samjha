export function jsonError(error: string, status: number, layer?: string): Response {
  return Response.json(layer ? { error, layer } : { error }, { status });
}

const DIGITS = /\d+/g;
const QUOTED = /(["'`“‘])[^"'`”’]*["'`”’]/g;
const NON_ASCII = /[^\x20-\x7e]+/g;
const MAX_CAUSE_CHARS = 200;

/**
 * The cause of a server error, fit for a log: a message can carry her answer or a
 * figure, so quoted text, digits and any non-Latin text are masked (R-GUARD-12).
 */
export function errorCause(err: unknown): string {
  const name = err instanceof Error ? err.name : typeof err;
  const message = err instanceof Error ? err.message : "";
  const masked = message.replace(QUOTED, "$1…$1").replace(NON_ASCII, "…").replace(DIGITS, "#");
  return `${name}: ${masked}`.slice(0, MAX_CAUSE_CHARS);
}

function routeOf(args: unknown[]): string {
  const first = args[0];
  return first instanceof Request ? `${first.method} ${new URL(first.url).pathname}` : "unknown route";
}

/** An unexpected throw must never leak detail to the client or produce an empty 500, but is logged (R-GUARD-12). */
export function guarded<A extends unknown[]>(
  handler: (...args: A) => Promise<Response>,
): (...args: A) => Promise<Response> {
  return async (...args) => {
    try {
      return await handler(...args);
    } catch (err) {
      console.error(`[samjha] ${routeOf(args)} failed: ${errorCause(err)}`);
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

/**
 * The body, or null once it passes `max` bytes. A chunked request declares no
 * length, so the limit is enforced while reading, not from the header alone.
 */
export async function readCapped(request: Request, max: number): Promise<Uint8Array<ArrayBuffer> | null> {
  if (declaredTooLarge(request, max)) {
    return null;
  }
  const reader = request.body?.getReader();
  if (!reader) {
    return new Uint8Array(new ArrayBuffer(0));
  }
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }
    size += value.byteLength;
    if (size > max) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const body = new Uint8Array(new ArrayBuffer(size));
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return body;
}

/** Multipart form data read under a size cap; a Response on any problem. */
export async function readFormCapped(request: Request, max: number): Promise<FormData | Response> {
  const body = await readCapped(request, max);
  if (body === null) {
    return jsonError("request too large", 413);
  }
  try {
    const type = request.headers.get("content-type") ?? "";
    return await new Response(body, { headers: { "content-type": type } }).formData();
  } catch {
    return jsonError("expected multipart form data", 400);
  }
}

/** Reads a JSON object body; returns a Response on any problem. */
export async function readJsonObject(
  request: Request,
): Promise<Record<string, unknown> | Response> {
  const body = await readCapped(request, MAX_JSON_BYTES);
  if (body === null) {
    return jsonError("body too large", 413);
  }
  const raw = new TextDecoder().decode(body);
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
