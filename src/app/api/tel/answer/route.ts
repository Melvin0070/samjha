import { getConfig } from "@/lib/config";
import { guarded, jsonError } from "../../_lib/guard";
import { getStore } from "../../_lib/store";
import { answerCall } from "../_lib/call-life";
import { readSignedWebhook, xmlResponse } from "../_lib/webhook";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ANSWER_PATH = "/api/tel/answer";
const CALL_UUID = /^[A-Za-z0-9-]{1,64}$/;

// A call starts here, and comes back here when a stream ends: an ended call hangs up,
// otherwise the next rung of the ladder (R-TEL-6, R-TEL-13, R-TEL-14, R-TEL-16, R-TEL-20).
export const POST = guarded(async (request: Request) => {
  const hook = await readSignedWebhook(request, ANSWER_PATH);
  if (!hook.ok) return hook.response;
  const callId = hook.params.CallUUID ?? "";
  if (!CALL_UUID.test(callId)) return jsonError("no call id", 400);
  const { sessionSecret, publicBaseUrl } = getConfig();
  const xml = await answerCall(getStore(), {
    callId,
    from: hook.params.From ?? "",
    origin: publicBaseUrl,
    secret: sessionSecret,
    nowMs: Date.now(),
  });
  return xmlResponse(xml);
});
