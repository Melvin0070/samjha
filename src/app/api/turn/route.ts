import { createHash } from "node:crypto";
import { saveFinishedRecord } from "@/app/api/_lib/record";
import type { CheckFactId, SessionState } from "@/core/types";
import type { TurnResponse } from "@/lib/api-types";
import { getConfig } from "@/lib/config";
import { signState, verifyToken } from "@/lib/token";
import { listenMode } from "../_lib/directive";
import { guarded, jsonError, MAX_TURN_BYTES, readFormCapped } from "../_lib/guard";
import { rateLimited } from "../_lib/rate-limit";
import {
  advance,
  type CallRef,
  currentCall,
  isStale,
  rememberTurn,
  replayOf,
  setLines,
  withCall,
} from "../_lib/session-store";
import { signedInstructions } from "../_lib/signed-lines";
import { type HandOver, isWatching, openHandOver } from "../_lib/speech-guard";
import { toView } from "../_lib/session-view";
import { type Answer, gradeTurn } from "../_lib/turn-engine";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const fail = jsonError;

/** What a replay needs: the token and view are rebuilt from the state rather than kept twice over. */
interface StoredTurn {
  state: SessionState;
  rest: Omit<TurnResponse, "token" | "view">;
}

// Save after the winner is remembered so a retry can finish the write without grading again.
async function committedResponse(turn: StoredTurn): Promise<Response> {
  if (turn.state.status !== "active") {
    const record = await saveFinishedRecord(turn.state, { channel: "app" }).catch(() => null);
    if (!record) return fail("record store unavailable", 503);
  }
  const body: TurnResponse = { ...turn.rest, token: signState(turn.state), view: toView(turn.state) };
  return Response.json(body);
}

/** The response already committed for this token and answer, or the stale-token refusal. */
async function replayOrRefuse(state: SessionState, answer: string): Promise<Response> {
  const again = replayOf(state, answer);
  return again ? committedResponse((await again) as StoredTurn) : fail("stale session token", 409);
}

/** The call whose watch should get this turn's lines, when one is running (R-GUARD-8). */
function watchedCall(state: SessionState): CallRef | null {
  const { openaiKey, speechGuard, serverless } = getConfig();
  const call = currentCall(state);
  if (!speechGuard || !openaiKey || !call || call.watchUntil <= Date.now()) {
    return null;
  }
  // One long-lived process holds every watch it started, so one it does not hold (after a
  // restart, say) does not exist. On serverless another instance may hold it.
  return serverless || isWatching(call.callId) ? call : null;
}

function handOverTo(call: CallRef | null): { callId: string; line: HandOver } | null {
  const { openaiKey } = getConfig();
  return call ? { callId: call.callId, line: openHandOver(call.callId, openaiKey) } : null;
}

/** Identifies what was submitted, so a lost response is replayed only for the very same answer. */
async function answerFingerprint(form: FormData): Promise<string> {
  const hash = createHash("sha256");
  for (const field of ["audio", "text", "sample", "overSamjha", "heldAt"]) {
    const value = form.get(field);
    if (value instanceof Blob) {
      hash.update(`${field}:blob:`).update(new Uint8Array(await value.arrayBuffer()));
    } else if (typeof value === "string") {
      hash.update(`${field}:text:${value}`);
    }
  }
  return hash.digest("base64url");
}

/** Her answer as the form carried it: a clip, the officer's typed text, or a bundled sample. */
function answerOf(form: FormData): Answer | null {
  const audio = form.get("audio");
  if (audio instanceof Blob) {
    return { kind: "audio", audio, overSamjha: form.get("overSamjha") === "1" };
  }
  const text = form.get("text");
  if (typeof text === "string") {
    return { kind: "text", text };
  }
  const sample = form.get("sample");
  return typeof sample === "string" ? { kind: "sample", id: sample } : null;
}

const HELD_AT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/;

/**
 * R-OFF-5: an answer the phone held offline names when it was held. The time is the device's
 * word, so it only describes the answer: a malformed one is kept as "unknown", never dropped.
 */
function heldOffline(form: FormData, state: SessionState, factId: CheckFactId): SessionState {
  const value = form.get("heldAt");
  if (typeof value !== "string") return state;
  const heldAt = HELD_AT.test(value) && Number.isFinite(Date.parse(value)) ? value : "unknown";
  const entry = { factId, heldAt, gradedAt: new Date().toISOString() };
  return { ...state, offlineHeld: [...(state.offlineHeld ?? []), entry] };
}

export const POST = guarded(async (request: Request) => {
  const form = await readFormCapped(request, MAX_TURN_BYTES);
  if (form instanceof Response) {
    return form;
  }
  const token = form.get("token");
  const state = typeof token === "string" ? verifyToken(token) : null;
  if (!state) {
    return fail("invalid token", 401);
  }
  if (rateLimited("turn", request, state.id)) {
    return fail("rate limited", 429);
  }
  const fingerprint = await answerFingerprint(form);
  if (isStale(state)) {
    // The same token with the same answer means its response was lost on the way back:
    // give that response, not a dead end. Any other answer on a stale token is refused.
    return replayOrRefuse(state, fingerprint);
  }
  const factId = state.facts[state.factIndex]?.factId;
  if (state.status !== "active" || !factId) {
    return fail("session is not active", 409);
  }

  const answer = answerOf(form);
  if (!answer) {
    return fail("send one of audio, text or sample", 400);
  }
  const startedAt = performance.now();
  // R-GUARD-8: opened now so it is ready when the verdict is; attaching takes about a second.
  let handOver = handOverTo(watchedCall(state));
  const graded = await gradeTurn(state, answer);
  if (!graded.ok) {
    handOver?.line.close();
    return fail(graded.error, graded.status, graded.layer);
  }
  const { prompts, grade, heard, asrProvider, sources, timings } = graded;
  const result = { ...graded.result, state: heldOffline(form, graded.result.state, factId) };
  const lang = state.lang;
  // Committed only once the lines exist, so a failure before this leaves her token usable.
  if (!advance(state, result.state)) {
    // A retry of this very answer that ran alongside the first gets the first's response.
    return replayOrRefuse(state, fingerprint);
  }
  const seq = result.state.ledger.length;
  setLines(state.id, { lines: prompts.map((p) => ({ text: p.text, freedom: p.freedom })), seq });
  // A call opened while this turn was graded is only known now; its watch must get these lines.
  const call = watchedCall(state);
  if (call?.callId !== handOver?.callId) {
    handOver?.line.close();
    handOver = handOverTo(call);
  }
  const delivering = handOver
    ? handOver.line.deliver(signedInstructions(prompts, lang, seq, state.id))
    : Promise.resolve(false);
  const reply = delivering.then((handed): StoredTurn => {
    const doneAt = performance.now();
    return {
      state: withCall(result.state),
      rest: {
        prompts,
        officerNote: result.officerNote,
        lastVerdict:
          result.state.ledger.findLast((turn) => turn.speaker === "borrower")?.verdict ?? grade.verdict,
        heard,
        asrProvider,
        sources: sources ?? [{ provider: asrProvider, text: heard }],
        mode: listenMode(result.state),
        reason: grade.reason,
        speechCheck: handed ? "server" : "browser",
        checkMs: Math.round(doneAt - startedAt),
        timings: {
          ...timings,
          linesMs: Math.max(0, Math.round(doneAt - startedAt) - timings.hearMs - timings.gradeMs),
        },
      },
    };
  });
  // Remembered from the commit, not once the hand-over is done: a retry in that window gets this reply.
  rememberTurn(state, fingerprint, reply);
  return committedResponse(await reply);
});
