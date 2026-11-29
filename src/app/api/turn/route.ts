import { createHash } from "node:crypto";
import { combine, conceptsFor, gradeDeterministic, rulesMeaning } from "@/core/grader";
import { agree, guardVerdict, type Heard, lateMeaningVerdict } from "@/core/guard";
import { findSample } from "@/core/samples";
import { MAX_FAILURES, step } from "@/core/session";
import { FACT_ORDER } from "@/core/types";
import type { DeterministicGrade, GradeResult, MeaningGrade, SessionState, Verdict } from "@/core/types";
import type { TurnResponse } from "@/lib/api-types";
import { getConfig } from "@/lib/config";
import { signState, verifyToken } from "@/lib/token";
import { rulesProvider } from "@/providers/meaning-rules";
import { getAsrSources, getCoaching, getMeaning } from "@/providers/registry";
import type { AnswerChannel } from "@/core/types";
import { within } from "../_lib/budget";
import { hearAll } from "../_lib/hear";
import { listenMode } from "../_lib/directive";
import { guarded, jsonError, MAX_TURN_BYTES, readFormCapped } from "../_lib/guard";
import { resolvePrompts } from "../_lib/prompts";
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

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_TEXT = 500;
/**
 * Each heard character is stored three times in the signed token (transcript and both
 * readings); uncapped, a chatty check outgrows the token before the 100-turn cap ends it.
 * Real answers are a few dozen characters.
 */
const MAX_HEARD = 300;
const MAX_AUDIO_BYTES = 2 * 1024 * 1024;

/**
 * True when the deterministic result alone settles the verdict, so no LLM call is needed.
 * A bare yes or no is settled either way: with a read-back pending it confirms or rejects
 * that figure, which the meaning check has no say in, and without one it never passes.
 */
function isDecisive(det: DeterministicGrade): boolean {
  if (det.intent === "empty" || det.intent === "yes" || det.intent === "no") {
    return true;
  }
  return det.intent === "answer" && det.numbers.length > 0 && det.numericOk === false;
}

/** The English gloss is for the record; her reply waits this long for it and no longer. */
const GLOSS_BUDGET_MS = 1500;
/** R-FAIL-10: a provider can take 8 s to give up; she does not wait on it past these. */
const MEANING_BUDGET_MS = 4000;
/** A model-written re-explanation usually takes 3 to 4 s; past this the canned one is spoken instead. */
const REEXPLAIN_BUDGET_MS = 3500;
const BEST_CASE_MEANING: MeaningGrade = {
  meaningCorrect: true,
  missingConcepts: [],
  extractedNumbers: [],
  confidence: 1,
  source: "llm",
};

/** Verdicts the meaning check cannot change once its most favourable answer still gives them. */
const MEANING_FREE: ReadonlySet<Verdict> = new Set(["fail", "noise", "void", "question"]);

const fail = jsonError;

/** What a replay needs: the token and view are rebuilt from the state rather than kept twice over. */
interface StoredTurn {
  state: SessionState;
  rest: Omit<TurnResponse, "token" | "view">;
}

function bodyOf(turn: StoredTurn): TurnResponse {
  return { ...turn.rest, token: signState(turn.state), view: toView(turn.state) };
}

/** The response already committed for this token and answer, or the stale-token refusal. */
async function replayOrRefuse(state: SessionState, answer: string): Promise<Response> {
  const again = replayOf(state, answer);
  return again ? Response.json(bodyOf((await again) as StoredTurn)) : fail("stale session token", 409);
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
  for (const field of ["audio", "text", "sample"]) {
    const value = form.get(field);
    if (value instanceof Blob) {
      hash.update(`${field}:blob:`).update(new Uint8Array(await value.arrayBuffer()));
    } else if (typeof value === "string") {
      hash.update(`${field}:text:${value}`);
    }
  }
  return hash.digest("base64url");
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
  const answer = await answerFingerprint(form);
  if (isStale(state)) {
    // The same token with the same answer means its response was lost on the way back:
    // give that response, not a dead end. Any other answer on a stale token is refused.
    return replayOrRefuse(state, answer);
  }
  const factId = FACT_ORDER[state.factIndex];
  if (state.status !== "active" || !factId) {
    return fail("session is not active", 409);
  }

  const startedAt = performance.now();
  // R-GUARD-8: opened now so it is ready when the verdict is; attaching takes about a second.
  let handOver = handOverTo(watchedCall(state));
  const audio = form.get("audio");
  const text = form.get("text");
  const sample = form.get("sample");
  let transcript = "";
  let asrProvider = "text";
  let durationSec: number | null = null;
  let audioBlob: Blob | null = null;
  let textEn = "";
  // Typed text has no second reading; it is the officer's fallback and is not guarded.
  let sources: Heard[] | null = null;
  let channel: AnswerChannel = "typed";

  if (audio instanceof Blob && audio.size === 0) {
    // The clip came out empty: treat as silence (R-FAIL-2).
    durationSec = 0;
    asrProvider = "none";
    channel = "voice";
  } else if (audio instanceof Blob) {
    if (audio.size > MAX_AUDIO_BYTES) {
      return fail("audio too large", 413);
    }
    const recognisers = getAsrSources();
    if (recognisers.length === 0) {
      return fail("key not set", 503, "asr");
    }
    const readings = await hearAll(recognisers, audio, { lang: state.lang });
    const primary = readings[0];
    if (!primary) {
      return fail("speech recognition failed", 502, "asr");
    }
    transcript = primary.text.slice(0, MAX_HEARD);
    textEn = primary.textEn.slice(0, MAX_HEARD);
    asrProvider = primary.provider;
    durationSec = primary.durationSec;
    audioBlob = audio;
    channel = "voice";
    sources = readings.map((r) => ({ provider: r.provider, text: r.text.slice(0, MAX_HEARD) }));
  } else if (typeof text === "string") {
    transcript = text.trim().slice(0, MAX_TEXT);
  } else if (typeof sample === "string") {
    const found = findSample(sample);
    if (!found) {
      return fail("unknown sample", 400);
    }
    transcript = found.text;
    asrProvider = "sample";
    channel = "sample";
    sources = [
      { provider: "sarvam (recorded)", text: found.text },
      { provider: "openai (recorded)", text: found.altText ?? found.text },
    ];
  } else {
    return fail("send one of audio, text or sample", 400);
  }

  const heardAt = performance.now();
  const lang = state.lang;
  const det = gradeDeterministic(factId, transcript, state.loan);
  const second = sources?.[1];
  const secondDet = second ? gradeDeterministic(factId, second.text, state.loan) : null;
  const meaningProvider = getMeaning();
  // A prompt caught by either recogniser voids the attempt.
  const detectCoaching = (text: string) =>
    getCoaching()
      .detect({ audio: audioBlob, transcript: text, lang })
      .catch(() => null);
  const coaching = (await detectCoaching(transcript)) ?? (second ? await detectCoaching(second.text) : null);

  const progress = state.facts[state.factIndex];
  const agreement = agree(det, secondDet);
  const verdictFor = (meaning: MeaningGrade): GradeResult => {
    const grade = combine(det, meaning, {
      progress,
      pendingReadback: state.pendingReadback,
      durationSec,
      loan: state.loan,
    });
    if (!sources) {
      return grade;
    }
    const guardedVerdict = guardVerdict(grade, agreement, { factId, pendingReadback: state.pendingReadback });
    return { ...grade, verdict: guardedVerdict.verdict, reason: guardedVerdict.reason ?? grade.reason };
  };
  const canReexplain = coaching === null && progress.failures + 1 < MAX_FAILURES;
  const reexplain = async (owed: readonly string[]): Promise<string> => {
    const input = {
      factId,
      loan: state.loan,
      lang,
      attempt: progress.failures + 1,
      owed: owed.length > 0 ? [...owed] : [...conceptsFor(factId)],
    };
    const written = await within<string | null>(meaningProvider.reexplain(input), REEXPLAIN_BUDGET_MS, null);
    return written ?? (await rulesProvider.reexplain(input));
  };
  // A fail that even a fully favourable meaning check could not rescue is known
  // already, so its re-explanation is written while the answer is still being checked.
  const bestCase = verdictFor(BEST_CASE_MEANING);
  const earlyReexplain = canReexplain && bestCase.verdict === "fail" ? reexplain(bestCase.owed) : null;
  const glossing =
    textEn || transcript === ""
      ? Promise.resolve(textEn)
      : within(meaningProvider.translate(transcript, lang).catch(() => ""), GLOSS_BUDGET_MS, "");

  const settledByRules = isDecisive(det) || MEANING_FREE.has(bestCase.verdict);
  const checked = settledByRules
    ? null
    : await within<MeaningGrade | null>(
        meaningProvider.grade({ factId, loan: state.loan, lang, transcript, deterministic: det }),
        MEANING_BUDGET_MS,
        null,
      );
  const gradedAt = performance.now();
  const ruled = verdictFor(checked ?? rulesMeaning(det, factId, state.loan));
  // A model that failed fast (bad key, quota) falls through to the rules inside the chain; that
  // must be treated like one that answered too late, or her answer is failed on the rules alone.
  const modelUnheard = checked === null || (checked.source === "rules" && meaningProvider.name !== "rules");
  const late = settledByRules || !modelUnheard ? null : lateMeaningVerdict(ruled);
  const guardedGrade: GradeResult = late ? { ...ruled, verdict: late.verdict, reason: late.reason ?? ruled.reason } : ruled;
  const willReexplain = guardedGrade.verdict === "fail" && canReexplain;
  const [reexplainText, gloss] = await Promise.all([
    willReexplain ? (earlyReexplain ?? reexplain(guardedGrade.owed)) : undefined,
    glossing,
  ]);
  const result = step(state, {
    type: "answer",
    reexplainText,
    transcript,
    textEn: gloss,
    grade: guardedGrade,
    channel,
    sources: sources ?? undefined,
    coaching,
    ts: new Date().toISOString(),
  });

  const prompts = await resolvePrompts(result.say, result.state);
  // Committed only once the lines exist, so a failure before this leaves her token usable.
  if (!advance(state, result.state)) {
    // A retry of this very answer that ran alongside the first gets the first's response.
    return replayOrRefuse(state, answer);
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
          result.state.ledger.findLast((turn) => turn.speaker === "borrower")?.verdict ?? guardedGrade.verdict,
        heard: transcript,
        asrProvider,
        sources: sources ?? [{ provider: asrProvider, text: transcript }],
        mode: listenMode(result.state),
        speechCheck: handed ? "server" : "browser",
        checkMs: Math.round(doneAt - startedAt),
        timings: {
          hearMs: Math.round(heardAt - startedAt),
          gradeMs: Math.round(gradedAt - heardAt),
          linesMs: Math.round(doneAt - gradedAt),
        },
      },
    };
  });
  // Remembered from the commit, not once the hand-over is done: a retry in that window gets this reply.
  rememberTurn(state, answer, reply);
  return Response.json(bodyOf(await reply));
});
