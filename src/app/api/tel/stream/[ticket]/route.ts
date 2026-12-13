import { upgradeWebSocket } from "@vercel/functions";
import { SEED_LOAN } from "@/core/loan";
import { createSession } from "@/core/session";
import { getConfig } from "@/lib/config";
import { getTts } from "@/providers/registry";
import { createCall } from "@/telephony/call-flow";
import { CallSocket, readClip } from "@/telephony/socket";
import { verifyTicket } from "@/telephony/ticket";
import { guarded, jsonError } from "../../../_lib/guard";
import { STORE_PREFIX, getStore } from "../../../_lib/store";
import { gradeTurn } from "../../../_lib/turn-engine";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// The Hobby plan's ceiling (ADR 0011). Piece 4 re-attaches a call that runs past it.
export const maxDuration = 300;

/** A finished call stays marked this long, so the answer route does not start it again. */
const ENDED_TTL_SEC = 3600;
/** One 64 KB Plivo message, with room to spare. */
const MAX_PAYLOAD = 128 * 1024;

type Params = { params: Promise<{ ticket: string }> };

// P-TEL-6, P-TEL-7: the call's audio stream. Only a ticket we signed opens it; nothing is spoken otherwise.
export const GET = guarded(async (_request: Request, { params }: Params) => {
  const { ticket } = await params;
  const check = verifyTicket(ticket, getConfig().sessionSecret, Date.now());
  if (!check.ok) {
    return jsonError("bad ticket", 401);
  }
  const callId = check.callId;
  // shortcut: every call is the demonstration check on the seed loan in Hindi (P-TEL-16); piece 7 looks up her loan.
  const opening = createSession(SEED_LOAN, "hi", `call-${callId}`, new Date().toISOString());
  return upgradeWebSocket((ws) => {
    const call = new CallSocket(
      createCall(opening),
      { send: (text) => ws.send(text), close: () => ws.close() },
      {
        clip: readClip,
        tts: getTts(),
        grade: gradeTurn,
        setTimer: (fn, ms) => setTimeout(fn, ms),
        hangup: async (reason) => {
          await getStore().set(`${STORE_PREFIX.call}${callId}:ended`, reason, ENDED_TTL_SEC);
        },
      },
    );
    ws.on("message", (data, isBinary) => {
      if (!isBinary) {
        call.onMessage(data.toString());
      }
    });
    ws.on("close", () => call.onClose());
  }, { maxPayload: MAX_PAYLOAD });
});
