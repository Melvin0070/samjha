import { upgradeWebSocket } from "@vercel/functions";
import { getConfig } from "@/lib/config";
import { getTts } from "@/providers/registry";
import { shouldRedirect } from "@/telephony/reattach";
import { CallSocket, parseFrame, readClip } from "@/telephony/socket";
import { verifyTicket } from "@/telephony/ticket";
import { guarded, jsonError } from "../../../_lib/guard";
import { getStore } from "../../../_lib/store";
import { gradeTurn } from "../../../_lib/turn-engine";
import { endedKey, saveTurn, startingState, streamOpened } from "../../_lib/call-life";
import { CALL_TTL_SEC } from "@/telephony/call-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// The Hobby plan's ceiling (ADR 0011). A call past 240 s re-attaches at a turn boundary (R-TEL-13).
export const maxDuration = 300;

/** One 64 KB Plivo message, with room to spare. */
const MAX_PAYLOAD = 128 * 1024;

type Params = { params: Promise<{ ticket: string }> };

// R-TEL-6, R-TEL-7: the call's audio stream. Only a ticket we signed opens it; nothing is spoken otherwise.
export const GET = guarded(async (_request: Request, { params }: Params) => {
  const { ticket } = await params;
  const check = verifyTicket(ticket, getConfig().sessionSecret, Date.now());
  if (!check.ok) {
    return jsonError("bad ticket", 401);
  }
  const callId = check.callId;
  const store = getStore();
  // Her loan was found from her number by the answer route (R-TEL-20); a re-attach resumes at the same question (R-TEL-13).
  const initial = await startingState(store, callId, new Date().toISOString());
  return upgradeWebSocket((ws) => {
    const openedAt = Date.now();
    // Set when we end the stream ourselves for a re-attach: what follows is not a hang-up.
    let redirecting = false;
    const call = new CallSocket(
      initial,
      { send: (text) => ws.send(text), close: () => ws.close() },
      {
        clip: readClip,
        tts: getTts(),
        grade: gradeTurn,
        setTimer: (fn, ms) => setTimeout(fn, ms),
        save: async (state) => {
          await saveTurn(store, callId, state, Date.now());
          if (state.endReason === null && shouldRedirect(openedAt, Date.now(), true)) {
            redirecting = true;
            ws.close();
          }
        },
        hangup: async (reason) => {
          await store.set(endedKey(callId), reason, CALL_TTL_SEC);
        },
      },
    );
    ws.on("message", (data, isBinary) => {
      if (isBinary || redirecting) return;
      const text = data.toString();
      if (parseFrame(text)?.event === "start") void streamOpened(store, callId);
      call.onMessage(text);
    });
    ws.on("close", () => {
      if (!redirecting) call.onClose();
    });
  }, { maxPayload: MAX_PAYLOAD });
});
