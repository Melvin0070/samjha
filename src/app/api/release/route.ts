import { ledgerHead, verifyLedger } from "@/core/ledger";
import { FACT_ORDER } from "@/core/types";
import type { ReleaseResponse } from "@/lib/api-types";
import { sealLedgerHead, verifyToken } from "@/lib/token";
import { guarded, jsonError, readJsonObject } from "../_lib/guard";
import { rateLimited } from "../_lib/rate-limit";
import { lenderProblem } from "../_lib/record-lender";
import { recordFactOrder } from "../_lib/record-fact-order";
import { claimRelease } from "../_lib/record-release-proof";
import { isKnown, isStale } from "../_lib/session-store";
import { getStore } from "../_lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function refuse(reason: string): Response {
  const body: ReleaseResponse = { released: false, reason, ledgerHead: null };
  return Response.json(body);
}

export const POST = guarded(async (request: Request) => {
  if (rateLimited("release", request)) {
    return jsonError("rate limited", 429);
  }
  const body = await readJsonObject(request);
  if (body instanceof Response) {
    return body;
  }
  const state = typeof body.token === "string" ? verifyToken(body.token) : null;
  if (!state) {
    return refuse("session signature is not valid");
  }
  if (isStale(state)) {
    return jsonError("stale session token", 409);
  }
  if (!verifyLedger(state.ledger)) {
    return refuse("ledger does not verify");
  }
  if (state.status === "branch_review") {
    return refuse("needs branch review");
  }
  if (state.status === "changed") {
    return refuse("loan terms changed");
  }
  if (state.status === "declined") {
    return refuse("borrower declined the loan");
  }
  const required = recordFactOrder(state.loan);
  if (required === null) {
    return refuse("loan fact configuration is invalid");
  }
  const floorOnly = required.length === FACT_ORDER.length;
  const allPassed = state.facts.length === required.length &&
    state.facts.every((fact, index) => fact.factId === required[index] && fact.status === "passed");
  if (state.status !== "passed" || !allPassed) {
    return refuse(floorOnly ? "not all six facts have passed" : "not all required facts have passed in order");
  }
  const known = isKnown(state.id);
  try {
    const problem = await lenderProblem(state.loan, state.signing?.insurance === "removed", body.payoutAccount, body.documentId);
    if (problem) return refuse(problem);
  } catch {
    return refuse("release store unavailable");
  }
  try {
    // Signed tokens do not expire. A shorter-lived claim would allow a replay.
    const claimed = await claimRelease(getStore(), state);
    if (!claimed) {
      return refuse("already released");
    }
  } catch {
    return refuse("release store unavailable");
  }
  let reason = floorOnly ? "all six facts passed" : "all required facts passed";
  if (state.demo) {
    const summary = floorOnly ? "all six passed" : reason;
    reason = `demonstration only: ${summary}, but not every answer was her recorded voice`;
  }
  const response: ReleaseResponse = {
    released: true,
    reason,
    ...(state.demo ? { demo: true } : {}),
    ledgerHead: ledgerHead(state.ledger),
    ledgerSeal: sealLedgerHead(state.ledger),
    ...(known ? {} : { replayCheck: "unavailable" as const }),
  };
  return Response.json(response);
});
