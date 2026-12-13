import { ledgerHead } from "@/core/ledger";
import { verifyToken } from "@/lib/token";
import { guarded, jsonError, readJsonObject } from "../../_lib/guard";
import { rateLimited } from "../../_lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// The call itself lives in the media worker (ADR 0013). This route is the app's side of it:
// it checks the session, then asks the worker, and it relays what the officer's screen may see.

const REF = /^[\w-]{8,64}$/;
const WORKER_WAIT_MS = 10_000;
const HTTP_UNAVAILABLE = 503;
const HTTP_BAD_GATEWAY = 502;

function worker(): { url: string; key: string } | null {
  const url = process.env.TEL_WORKER_URL?.trim().replace(/\/$/, "") ?? "";
  const key = process.env.TEL_WORKER_KEY?.trim() ?? "";
  return url === "" || key === "" ? null : { url, key };
}

async function relay(path: string, init: RequestInit): Promise<Response> {
  const to = worker();
  if (!to) {
    return jsonError("key not set", HTTP_UNAVAILABLE, "phone");
  }
  try {
    const answer = await fetch(`${to.url}${path}`, {
      ...init,
      headers: { ...init.headers, authorization: `Bearer ${to.key}` },
      signal: AbortSignal.timeout(WORKER_WAIT_MS),
      cache: "no-store",
    });
    return Response.json(await answer.json(), { status: answer.status });
  } catch {
    return jsonError("the phone worker did not answer", HTTP_BAD_GATEWAY, "phone");
  }
}

/** With no `ref`: whether a call can be asked for at all. With one: the call as the officer may see it (R-TEL-19). */
export const GET = guarded((request: Request) => {
  const ref = new URL(request.url).searchParams.get("ref");
  if (ref === null) {
    return Promise.resolve(Response.json({ available: worker() !== null }));
  }
  if (!REF.test(ref)) {
    return Promise.resolve(jsonError("no such call", 404));
  }
  return relay(`/tel/call/${ref}`, { method: "GET" });
});

/** R-TEL-15: a call is placed only for a session this server issued. */
export const POST = guarded(async (request: Request) => {
  if (rateLimited("session", request)) {
    return jsonError("rate limited", 429);
  }
  const body = await readJsonObject(request);
  if (body instanceof Response) {
    return body;
  }
  const state = typeof body.token === "string" ? verifyToken(body.token) : null;
  if (!state) {
    return jsonError("session signature is not valid", 401);
  }
  if (body.flow !== undefined && body.flow !== "signing") {
    return jsonError("unknown check flow", 400);
  }
  if (body.revise !== undefined && (typeof body.revise !== "string" || !REF.test(body.revise))) {
    return jsonError("no such call", 404);
  }
  return relay("/tel/call", {
    method: "POST",
    headers: { "content-type": "application/json" },
    // `revise`: the branch takes the refused insurance off and the phone rings again (R-TEL-23).
    body: JSON.stringify({ sessionId: state.id, lang: state.lang, ledgerHead: ledgerHead(state.ledger), flow: body.flow, revise: body.revise }),
  });
});
