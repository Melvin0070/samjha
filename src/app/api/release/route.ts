import { ledgerHead, verifyLedger } from "@/core/ledger";
import type { ReleaseResponse } from "@/lib/api-types";
import { sealLedgerHead, verifyToken } from "@/lib/token";
import { guarded, jsonError, readJsonObject } from "../_lib/guard";
import { rateLimited } from "../_lib/rate-limit";
import { claimRelease } from "../_lib/record-release-proof";
import { isKnown, isStale } from "../_lib/session-store";
import { getStore } from "../_lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const FACT_COUNT = 6;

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
  const allPassed =
    state.facts.length === FACT_COUNT && state.facts.every((f) => f.status === "passed");
  if (state.status !== "passed" || !allPassed) {
    return refuse("not all six facts have passed");
  }
  const known = isKnown(state.id);
  try {
    // Signed tokens do not expire. A shorter-lived claim would allow a replay.
    const claimed = await claimRelease(getStore(), state);
    if (!claimed) {
      return refuse("already released");
    }
  } catch {
    return refuse("release store unavailable");
  }
  const response: ReleaseResponse = {
    released: true,
    reason: state.demo
      ? "demonstration only: all six passed, but not every answer was her recorded voice"
      : "all six facts passed",
    ...(state.demo ? { demo: true } : {}),
    ledgerHead: ledgerHead(state.ledger),
    ledgerSeal: sealLedgerHead(state.ledger),
    ...(known ? {} : { replayCheck: "unavailable" as const }),
  };
  return Response.json(response);
});
