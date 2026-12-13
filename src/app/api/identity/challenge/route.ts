import { drawChallenge } from "@/identity/liveness";
import { signChallenge } from "@/identity/ticket";
import { guarded, jsonError } from "../../_lib/guard";
import { rateLimited } from "../../_lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The server draws the moves; the phone only learns them here (R-ID-16). */
export const POST = guarded(async (request: Request) => {
  if (rateLimited("session", request)) return jsonError("rate limited", 429);
  const random = new Uint32Array(2);
  crypto.getRandomValues(random);
  const max = 2 ** 32;
  const challenge = drawChallenge(crypto.randomUUID(), random[0] / max, random[1] / max, Date.now());
  return Response.json({ challenge, ticket: signChallenge(challenge) });
});
