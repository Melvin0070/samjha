import { judge, notMeasured, readSamples } from "@/identity/liveness";
import type { IdentityResult } from "@/identity/liveness";
import { openTicket, signResult, spend } from "@/identity/ticket";
import { guarded, jsonError, readCapped } from "../../_lib/guard";
import { rateLimited } from "../../_lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// 400 samples of three short fields fit in ~25 KB. A camera frame does not (R-ID-17).
const MAX_BODY_BYTES = 32 * 1024;
const BODY_KEYS = ["ticket", "outcome", "samples"];
const UNMEASURED = ["refused", "no_camera", "model_failed"] as const;
type Unmeasured = (typeof UNMEASURED)[number];

export const POST = guarded(async (request: Request) => {
  if (rateLimited("session", request)) return jsonError("rate limited", 429);
  const raw = await readCapped(request, MAX_BODY_BYTES);
  if (raw === null) return jsonError("body too large", 413);
  let body: unknown;
  try {
    body = JSON.parse(new TextDecoder().decode(raw));
  } catch {
    return jsonError("invalid json", 400);
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) return jsonError("expected a json object", 400);
  const fields = body as Record<string, unknown>;
  for (const key of Object.keys(fields)) {
    if (!BODY_KEYS.includes(key)) return jsonError(`unexpected field ${key.slice(0, 20)}`, 400);
  }
  // Refused or camera-less needs no ticket: the check goes on and a person follows up (R-ID-15, R-ID-18).
  if (UNMEASURED.includes(fields.outcome as Unmeasured)) {
    return answer(notMeasured(fields.outcome as Unmeasured, null));
  }
  if (fields.outcome !== "measured") return jsonError("unknown outcome", 400);
  const challenge = openTicket(fields.ticket);
  if (!challenge) return jsonError("unknown challenge", 400);
  if (Date.now() > challenge.expiresAt) return jsonError("challenge expired", 410);
  const samples = readSamples(fields.samples);
  if (!samples) return jsonError("samples must be numbers only", 400);
  if (!spend(challenge.id)) return jsonError("challenge already used", 409);
  return answer(judge(challenge, samples));
});

/** The verdict, and the same verdict signed for `POST /api/session` to copy into the session. */
function answer(result: IdentityResult): Response {
  return Response.json({ ...result, signed: signResult(result) });
}
