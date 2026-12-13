import { verifyLedger } from "@/core/ledger";
import { reviseSigningLoan } from "@/core/session";
import type { SessionResponse } from "@/lib/api-types";
import { signState, verifyToken } from "@/lib/token";
import { listenMode } from "../../_lib/directive";
import { guarded, jsonError, readJsonObject } from "../../_lib/guard";
import { resolvePrompts } from "../../_lib/prompts";
import { rateLimited } from "../../_lib/rate-limit";
import { advance, isKnown, isStale } from "../../_lib/session-store";
import { toView } from "../../_lib/session-view";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The branch action is available only for synthetic signing data. Nothing is disbursed. */
export const POST = guarded(async (request: Request) => {
  const body = await readJsonObject(request);
  if (body instanceof Response) return body;
  const state = typeof body.token === "string" ? verifyToken(body.token) : null;
  if (!state || !verifyLedger(state.ledger)) return jsonError("invalid token", 401);
  if (rateLimited("revise", request, state.id)) return jsonError("rate limited", 429);
  if (!isKnown(state.id) || isStale(state)) return jsonError("stale session token", 409);
  const revised = reviseSigningLoan(state, new Date().toISOString());
  if (!revised) return jsonError("this check has no revisable insurance refusal", 409);
  const prompts = await resolvePrompts(revised.say, revised.state);
  if (!advance(state, revised.state)) return jsonError("stale session token", 409);
  const reply: SessionResponse = {
    token: signState(revised.state), view: toView(revised.state), prompts, lastVerdict: null,
    officerNote: revised.officerNote, mode: listenMode(revised.state),
  };
  return Response.json(reply, { headers: { "Cache-Control": "no-store" } });
});
