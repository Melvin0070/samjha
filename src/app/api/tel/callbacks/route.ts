import { createHash, timingSafeEqual } from "node:crypto";
import { guarded, jsonError } from "../../_lib/guard";
import { rateLimited } from "../../_lib/rate-limit";
import { phoneWorker, relayPhoneWorker } from "../worker-relay";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const BEARER = /^Bearer (.+)$/;

function officerCode(): string | null {
  const worker = phoneWorker();
  const code = process.env.TEL_OFFICER_CODE?.trim();
  return worker && code && code !== worker.key ? code : null;
}

const digest = (code: string): Buffer => createHash("sha256").update(code).digest();

export const GET = () => Promise.resolve(Response.json({ available: officerCode() !== null }, { headers: { "cache-control": "no-store" } }));

export const POST = guarded(async (request: Request) => {
  const wanted = officerCode();
  if (!wanted) return jsonError("callback queue unavailable", 404);
  if (rateLimited("ask", request)) return jsonError("rate limited", 429);
  const given = BEARER.exec(request.headers.get("authorization") ?? "")?.[1];
  if (!given || !timingSafeEqual(digest(given), digest(wanted))) return jsonError("invalid officer code", 401);
  const response = await relayPhoneWorker("/tel/callbacks", { method: "GET", redirect: "error" });
  response.headers.set("cache-control", "no-store");
  return response;
});
