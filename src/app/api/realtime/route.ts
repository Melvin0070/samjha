import { getConfig, REALTIME_VOICE } from "@/lib/config";
import { verifyToken } from "@/lib/token";
import { PROVIDER_TIMEOUT_MS } from "@/providers/http";
import { declaredTooLarge, guarded, jsonError } from "../_lib/guard";
import { rateLimited } from "../_lib/rate-limit";
import { voiceRules } from "@/core/voice-rules";
import { isStale } from "../_lib/session-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const URL_CALLS = "https://api.openai.com/v1/realtime/calls";
const MAX_SDP_CHARS = 64 * 1024;
const TOKEN_HEADER = "x-samjha-token";
/** One connection and a few reconnects; more is someone using the session as a free voice line. */
const MAX_CALLS_PER_SESSION = 4;
const MAX_TRACKED_SESSIONS = 5000;
const calls = new Map<string, number>();

function overCallLimit(sessionId: string): boolean {
  if (calls.size > MAX_TRACKED_SESSIONS) {
    calls.clear();
  }
  const count = (calls.get(sessionId) ?? 0) + 1;
  calls.set(sessionId, count);
  return count > MAX_CALLS_PER_SESSION;
}

/**
 * Exchanges the browser's SDP offer for the model's answer. The API key and the
 * session settings stay here, so the browser never holds a credential (R-RUN-4).
 */
export const POST = guarded(async (request: Request) => {
  if (rateLimited("realtime", request)) {
    return jsonError("rate limited", 429);
  }
  const { openaiKey, realtimeModel } = getConfig();
  if (!openaiKey) {
    return jsonError("key not set", 503, "realtime");
  }
  if (declaredTooLarge(request, MAX_SDP_CHARS)) {
    return jsonError("request too large", 413);
  }
  const state = verifyToken(request.headers.get(TOKEN_HEADER) ?? "");
  if (!state) {
    return jsonError("invalid token", 401);
  }
  if (state.status !== "active" || isStale(state)) {
    return jsonError("session is not active", 409);
  }
  if (overCallLimit(state.id)) {
    return jsonError("too many voice connections for this session", 429);
  }
  const sdp = await request.text();
  if (sdp.trim() === "" || sdp.length > MAX_SDP_CHARS) {
    return jsonError("an SDP offer is required", 400);
  }

  const session = {
    type: "realtime",
    model: realtimeModel,
    instructions: voiceRules(state.lang),
    output_modalities: ["audio"],
    audio: {
      input: {
        // She is heard, but the model answers only when the server's verdict arrives (R-GUARD-1).
        turn_detection: {
          type: "semantic_vad",
          eagerness: "auto",
          create_response: false,
          interrupt_response: true,
        },
      },
      output: { voice: REALTIME_VOICE },
    },
  };
  const form = new FormData();
  form.set("sdp", sdp);
  form.set("session", JSON.stringify(session));

  const upstream = await fetch(URL_CALLS, {
    method: "POST",
    headers: { Authorization: `Bearer ${openaiKey}`, "OpenAI-Safety-Identifier": state.id },
    body: form,
    signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
  });
  if (!upstream.ok) {
    // Status only: the upstream body can echo request content.
    return jsonError(`voice model refused the call (${upstream.status})`, 502, "realtime");
  }
  return new Response(await upstream.text(), { headers: { "content-type": "application/sdp" } });
});
