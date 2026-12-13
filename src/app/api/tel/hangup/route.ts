import { guarded } from "../../_lib/guard";
import { getStore } from "../../_lib/store";
import { sealCall } from "../_lib/call-life";
import { readSignedWebhook } from "../_lib/webhook";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const HANGUP_PATH = "/api/tel/hangup";
const CALL_UUID = /^[A-Za-z0-9-]{1,64}$/;

// She hung up: the record is sealed as it stands, not finished, and the call is never started again (R-TEL-17).
export const POST = guarded(async (request: Request) => {
  const hook = await readSignedWebhook(request, HANGUP_PATH);
  if (!hook.ok) return hook.response;
  const callId = hook.params.CallUUID ?? "";
  if (CALL_UUID.test(callId)) await sealCall(getStore(), callId, Date.now());
  return new Response(null, { status: 204 });
});
