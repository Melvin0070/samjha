import { guarded } from "../../_lib/guard";
import { readSignedWebhook } from "../_lib/webhook";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const HANGUP_PATH = "/api/tel/hangup";

// shortcut: acknowledges only; sealing the record on hang-up is P-TEL-17 (piece 4).
export const POST = guarded(async (request: Request) => {
  const hook = await readSignedWebhook(request, HANGUP_PATH);
  if (!hook.ok) return hook.response;
  return new Response(null, { status: 204 });
});
