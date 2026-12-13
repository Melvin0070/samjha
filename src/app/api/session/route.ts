import { LOANS, SEED_LOAN } from "@/core/loan";
import { loanProblem } from "@/core/loan-validation";
import { createSession } from "@/core/session";
import { LANGS } from "@/core/types";
import type { Lang } from "@/core/types";
import type { SessionResponse } from "@/lib/api-types";
import { signState } from "@/lib/token";
import { openResult } from "@/identity/ticket";
import { listenMode } from "../_lib/directive";
import { guarded, jsonError, readJsonObject } from "../_lib/guard";
import { resolvePrompts } from "../_lib/prompts";
import { rateLimited } from "../_lib/rate-limit";
import { registerSession } from "../_lib/session-store";
import { toView } from "../_lib/session-view";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function isLang(value: unknown): value is Lang {
  return LANGS.includes(value as Lang);
}

export const POST = guarded(async (request: Request) => {
  if (rateLimited("session", request)) {
    return jsonError("rate limited", 429);
  }
  const body = await readJsonObject(request);
  if (body instanceof Response) {
    return body;
  }
  if (!isLang(body.lang)) {
    return jsonError("lang must be hi, bho or mai", 400);
  }
  const loanId = body.loanId ?? SEED_LOAN.id;
  if (typeof loanId !== "string" || !Object.hasOwn(LOANS, loanId)) {
    return jsonError("unknown loan", 400);
  }
  if (body.flow !== undefined && body.flow !== "signing") {
    return jsonError("unknown check flow", 400);
  }
  if (body.understanding !== undefined && (typeof body.understanding !== "boolean" || body.flow !== "signing")) {
    return jsonError("understanding questions belong to the signing flow", 400);
  }
  const loan = LOANS[loanId];
  const problem = loanProblem(loan);
  if (problem) return jsonError(problem, 422);
  // A missing or forged identity result never stops the check; the session just carries none (R-ID-15).
  const identity = openResult(body.identity);
  const result = createSession(loan, body.lang, crypto.randomUUID(), new Date().toISOString(), body.flow, body.understanding === true);
  if (identity) result.state.identity = identity;
  registerSession(result.state);
  const response: SessionResponse = {
    token: signState(result.state),
    view: toView(result.state),
    prompts: await resolvePrompts(result.say, result.state),
    officerNote: result.officerNote,
    lastVerdict: null,
    mode: listenMode(result.state),
  };
  return Response.json(response);
});
