import { after } from "next/server";
import type { TurnLines } from "@/core/call-watch";
import type { SessionState } from "@/core/types";
import type { RealtimeResponse } from "@/lib/api-types";
import { getConfig, REALTIME_VOICE } from "@/lib/config";
import { signState, verifyToken } from "@/lib/token";
import { PROVIDER_TIMEOUT_MS } from "@/providers/http";
import { guarded, jsonError, readJsonObject } from "../_lib/guard";
import { rateLimited } from "../_lib/rate-limit";
import { isStale, latestLines, setCall } from "../_lib/session-store";
import { signedInstructions } from "../_lib/signed-lines";
import { MAX_CALL_MS, watchCall } from "../_lib/speech-guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// The server's watch on the call runs on after the response, for as long as the platform allows.
export const maxDuration = 300;

const URL_CALLS = "https://api.openai.com/v1/realtime/calls";
const MAX_SDP_CHARS = 64 * 1024;
/** On serverless hosting the watch must end before the function is cut off at `maxDuration`. */
const SERVERLESS_WATCH_MS = 280_000;
/** One connection and a few reconnects; more is someone using the session as a free voice line. */
const MAX_CALLS_PER_SESSION = 4;
const MAX_TRACKED_SESSIONS = 5000;
const calls = new Map<string, number>();

/** Counts a call that was actually opened; a refused or failed attempt costs the session nothing. */
function countCall(sessionId: string): void {
  const opened = (calls.get(sessionId) ?? 0) + 1;
  calls.delete(sessionId);
  calls.set(sessionId, opened);
  if (calls.size > MAX_TRACKED_SESSIONS) {
    const oldest = calls.keys().next().value;
    if (oldest !== undefined) {
      calls.delete(oldest);
    }
  }
}

/**
 * What the browser will say when it connects: Samjha's lines since her last
 * turn. The record keeps their words but not how freely each may be said, so
 * until the next turn the watch holds them to their figures and weekdays only.
 */
function linesSinceHerTurn(state: SessionState): TurnLines {
  const lastHers = state.ledger.findLastIndex((turn) => turn.speaker === "borrower");
  const lines = state.ledger
    .slice(lastHers + 1)
    .filter((turn) => turn.speaker === "samjha")
    .map((turn) => ({ text: turn.textOrig, freedom: "rephrase" as const }));
  return { lines, seq: state.ledger.length };
}

/**
 * Exchanges the browser's SDP offer for the model's answer. The API key and the
 * session settings stay here, so the browser never holds a credential (R-RUN-4).
 */
export const POST = guarded(async (request: Request) => {
  if (rateLimited("realtime", request)) {
    return jsonError("rate limited", 429);
  }
  const { openaiKey, realtimeModel, speechGuard, serverless } = getConfig();
  if (!openaiKey) {
    return jsonError("key not set", 503, "realtime");
  }
  // The token rides in the body: it grows with the ledger and outgrows a header within one session.
  const body = await readJsonObject(request);
  if (body instanceof Response) {
    return body;
  }
  const state = typeof body.token === "string" ? verifyToken(body.token) : null;
  if (!state) {
    return jsonError("invalid token", 401);
  }
  if (state.signing) {
    return jsonError("signing checks use issued audio, not generative speech", 409, "realtime");
  }
  if (state.status !== "active" || isStale(state)) {
    return jsonError("session is not active", 409);
  }
  const sdp = typeof body.sdp === "string" ? body.sdp : "";
  if (sdp.trim() === "" || sdp.length > MAX_SDP_CHARS) {
    return jsonError("an SDP offer is required", 400);
  }
  if ((calls.get(state.id) ?? 0) >= MAX_CALLS_PER_SESSION) {
    return jsonError("too many voice connections for this session", 429);
  }

  const initial = linesSinceHerTurn(state);
  const session = {
    type: "realtime",
    model: realtimeModel,
    // Signed from the first moment: any update to the session echoes these instructions to the
    // watch, and unsigned ones would lock it before Samjha has said a word.
    instructions: signedInstructions(initial.lines, state.lang, initial.seq, state.id),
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

  let upstream: Response;
  try {
    upstream = await fetch(URL_CALLS, {
      method: "POST",
      headers: { Authorization: `Bearer ${openaiKey}`, "OpenAI-Safety-Identifier": state.id },
      body: form,
      signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
    });
  } catch {
    return jsonError("voice model did not answer", 502, "realtime");
  }
  if (!upstream.ok) {
    // Status only: the upstream body can echo request content.
    return jsonError(`voice model refused the call (${upstream.status})`, 502, "realtime");
  }
  const answer = await upstream.text();
  countCall(state.id);
  const callId = upstream.headers.get("location")?.split("/").pop() ?? "";
  const guarded = speechGuard && callId !== "";
  const watchMs = serverless ? SERVERLESS_WATCH_MS : MAX_CALL_MS;
  // A session that reconnects without a watch must not keep pointing at its old call.
  const next: SessionState = { ...state };
  delete next.callId;
  delete next.callWatchUntil;
  const watchUntil = Date.now() + watchMs;
  // Recorded here too, not only in the token: a turn committed while the call was being
  // opened keeps its own token, and the next turn must still find this call.
  setCall(state, guarded ? { callId, watchUntil } : null);
  if (guarded) {
    // That turn may have handed its lines to the old call already; the watch starts from them.
    const lines = isStale(state) ? (latestLines(state.id) ?? initial) : initial;
    const watching = watchCall({ callId, sessionId: state.id }, openaiKey, lines, watchMs);
    // Keeps a serverless function alive for the watch; elsewhere the process is there anyway.
    after(() => watching);
    // The call travels in the token, so whichever instance grades a turn can hand its lines to the watch.
    next.callId = callId;
    next.callWatchUntil = watchUntil;
  }
  const reply: RealtimeResponse = {
    sdp: answer,
    token: signState(next),
    speechCheck: guarded ? "server" : "browser",
  };
  return Response.json(reply);
});
