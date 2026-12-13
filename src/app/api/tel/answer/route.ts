import { getConfig } from "@/lib/config";
import { signTicket } from "@/telephony/ticket";
import { streamXml } from "@/telephony/xml";
import { guarded, jsonError } from "../../_lib/guard";
import { readSignedWebhook, xmlResponse } from "../_lib/webhook";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ANSWER_PATH = "/api/tel/answer";
/** Plivo opens the stream within seconds of reading the XML; a stale ticket is refused. */
const TICKET_TTL_MS = 60_000;
const CALL_UUID = /^[A-Za-z0-9-]{1,64}$/;

// A call starts, and after a dropped stream resumes, here: disclosure, then a stream with a ticket for this call.
export const POST = guarded(async (request: Request) => {
  const hook = await readSignedWebhook(request, ANSWER_PATH);
  if (!hook.ok) return hook.response;
  const callId = hook.params.CallUUID ?? "";
  if (!CALL_UUID.test(callId)) return jsonError("no call id", 400);
  const { sessionSecret, publicBaseUrl } = getConfig();
  const ticket = signTicket(callId, Date.now() + TICKET_TTL_MS, sessionSecret);
  return xmlResponse(streamXml(publicBaseUrl, ticket));
});
