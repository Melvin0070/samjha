import { createSession } from "@/core/session";
import { LANGS } from "@/core/types";
import type { Lang } from "@/core/types";
import { LOANS, SEED_LOAN } from "@/core/loan";
import type { CreateSessionRequest, SessionResponse } from "@/lib/api-types";
import { signState } from "@/lib/token";
import { resolvePrompts } from "../_lib/prompts";
import { toView } from "../_lib/session-view";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function isLang(value: unknown): value is Lang {
  return LANGS.includes(value as Lang);
}

export async function POST(request: Request) {
  let body: Partial<CreateSessionRequest>;
  try {
    body = (await request.json()) as Partial<CreateSessionRequest>;
  } catch {
    return Response.json({ error: "invalid json" }, { status: 400 });
  }
  if (!isLang(body.lang)) {
    return Response.json({ error: "lang must be hi, bho or mai" }, { status: 400 });
  }
  const loan = LOANS[body.loanId ?? SEED_LOAN.id];
  if (!loan) {
    return Response.json({ error: "unknown loan" }, { status: 400 });
  }
  const result = createSession(loan, body.lang, crypto.randomUUID(), new Date().toISOString());
  const response: SessionResponse = {
    token: signState(result.state),
    view: toView(result.state),
    prompts: await resolvePrompts(result.say, result.state),
    officerNote: result.officerNote,
    lastVerdict: null,
  };
  return Response.json(response);
}
