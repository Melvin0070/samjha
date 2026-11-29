import { createHash } from "node:crypto";
import { combine, conceptsFor, gradeDeterministic, rulesMeaning } from "@/core/grader";
import { agree, guardVerdict, type Heard, lateMeaningVerdict } from "@/core/guard";
import { findSample } from "@/core/samples";
import { MAX_FAILURES, step } from "@/core/session";
import { FACT_ORDER } from "@/core/types";
import type { DeterministicGrade, GradeResult, MeaningGrade, Verdict } from "@/core/types";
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
import { advance, isStale, rememberTurn, replayOf } from "../_lib/session-store";
import { signedInstructions } from "../_lib/signed-lines";
import { openHandOver } from "../_lib/speech-guard";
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

/** True when the deterministic result alone settles the verdict, so no LLM call is needed. */
function isDecisive(det: DeterministicGrade, pendingReadback: number | null): boolean {
  if (det.intent === "empty") {
    return true;
  }
  const bareAffirmation = det.intent === "yes" || det.intent === "no";
  if (bareAffirmation && pendingReadback === null) {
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
  if (rateLimited("turn", request)) {
    return fail("rate limited", 429);
  }
  const form = await readFormCapped(request, MAX_TURN_BYTES);
  if (form instanceof Response) {
    return form;
  }
  const token = form.get("token");
  const state = typeof token === "string" ? verifyToken(token) : null;
  if (!state) {
    return fail("invalid token", 401);
  }
  const answer = await answerFingerprint(form);
  if (isStale(state)) {
    // The same token with the same answer means its response was lost on the way back:
    // give that response, not a dead end. Any other answer on a stale token is refused.
    const again = replayOf(state, answer);
    return again ? Response.json(again) : fail("stale session token", 409);
  }
  const factId = FACT_ORDER[state.factIndex];
  if (state.status !== "active" || !factId) {
    return fail("session is not active", 409);
  }

  const startedAt = performance.now();
  // R-GUARD-8: opened now so it is ready when the verdict is; attaching takes about a second.
  const { openaiKey, speechGuard } = getConfig();
  const watched = state.callId !== undefined && (state.callWatchUntil ?? 0) > Date.now();
  const handOver = speechGuard && openaiKey && watched && state.callId ? openHandOver(state.callId, openaiKey) : null;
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

  const settledByRules = isDecisive(det, state.pendingReadback) || MEANING_FREE.has(bestCase.verdict);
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
    return fail("stale session token", 409);
  }
  const handed = handOver
    ? await handOver.deliver(signedInstructions(prompts, lang, result.state.ledger.length, state.id))
    : false;
  const doneAt = performance.now();
  const body: TurnResponse = {
    token: signState(result.state),
    view: toView(result.state),
    prompts,
    officerNote: result.officerNote,
    lastVerdict: result.state.ledger.findLast((turn) => turn.speaker === "borrower")?.verdict ?? guardedGrade.verdict,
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
  };
  rememberTurn(state, answer, body);
  return Response.json(body);
});
