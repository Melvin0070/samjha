import { verifyLedger, ledgerHead } from "@/core/ledger";
import type { ReleaseResponse } from "@/lib/api-types";
import { verifyToken } from "@/lib/token";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function refuse(reason: string): Response {
  const body: ReleaseResponse = { released: false, reason, ledgerHead: null };
  return Response.json(body);
}

export async function POST(request: Request) {
  let token: unknown;
  try {
    token = ((await request.json()) as { token?: unknown }).token;
  } catch {
    return refuse("invalid request");
  }
  const state = typeof token === "string" ? verifyToken(token) : null;
  if (!state) {
    return refuse("session signature is not valid");
  }
  if (!verifyLedger(state.ledger)) {
    return refuse("ledger does not verify");
  }
  if (state.status === "branch_review") {
    return refuse("needs branch review");
  }
  const allPassed = state.facts.length === 6 && state.facts.every((f) => f.status === "passed");
  if (state.status !== "passed" || !allPassed) {
    return refuse("not all six facts have passed");
  }
  const body: ReleaseResponse = {
    released: true,
    reason: "all six facts passed",
    ledgerHead: ledgerHead(state.ledger),
  };
  return Response.json(body);
}
