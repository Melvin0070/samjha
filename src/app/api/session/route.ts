import { LOANS, SEED_LOAN } from "@/core/loan";
import { loanProblem } from "@/core/loan-validation";
import { keepWords } from "@/core/need";
import { createSession } from "@/core/session";
import { LANGS } from "@/core/types";
import type { Lang, StatedNeed } from "@/core/types";
import type { SessionResponse } from "@/lib/api-types";
import { signState } from "@/lib/token";
import { openResult } from "@/identity/ticket";
import { listenMode } from "../_lib/directive";
import { guarded, jsonError, readJsonObject } from "../_lib/guard";
import { boundLoan } from "../_lib/record-lender";
import { resolvePrompts } from "../_lib/prompts";
import { rateLimited } from "../_lib/rate-limit";
import { registerSession } from "../_lib/session-store";
import { toView } from "../_lib/session-view";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function isLang(value: unknown): value is Lang {
  return LANGS.includes(value as Lang);
}

/** Longest answer kept from her application, in characters. */
const MAX_ANSWER = 500;

const isAnswer = (v: unknown): v is string => typeof v === "string" && v.length <= MAX_ANSWER;

/** R-NEED-1: her four answers, kept as text. Null when absent, false when malformed. */
function readNeed(value: unknown): StatedNeed | null | false {
  if (value === undefined) return null;
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  const amountOk = v.amount === null || (typeof v.amount === "number" && Number.isSafeInteger(v.amount) && v.amount > 0);
  if (!isAnswer(v.purpose) || !isAnswer(v.user) || !isAnswer(v.repayer) || !amountOk) return false;
  return { purpose: keepWords(v.purpose), amount: v.amount as number | null, user: keepWords(v.user), repayer: keepWords(v.repayer) };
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
  const loan = boundLoan(LOANS[loanId]);
  const problem = loanProblem(loan);
  if (problem) return jsonError(problem, 422);
  // A missing or forged identity result never stops the check; the session just carries none (R-ID-15).
  const identity = openResult(body.identity);
  const need = readNeed(body.need);
  if (need === false || (need && body.flow !== "signing")) return jsonError("need must be four answers on the signing flow", 400);
  const result = createSession(loan, body.lang, crypto.randomUUID(), new Date().toISOString(), body.flow, body.understanding === true, need ?? undefined);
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
