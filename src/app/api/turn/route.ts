import { combine, conceptsFor, gradeDeterministic, rulesMeaning } from "@/core/grader";
import { findSample } from "@/core/samples";
import { MAX_FAILURES, step } from "@/core/session";
import { FACT_ORDER } from "@/core/types";
import type { DeterministicGrade, MeaningGrade } from "@/core/types";
import type { TurnResponse } from "@/lib/api-types";
import { signState, verifyToken } from "@/lib/token";
import { asrKeyterms } from "@/providers/keyterms";
import { getAsr, getCoaching, getMeaning } from "@/providers/registry";
import { declaredTooLarge, guarded, jsonError, MAX_TURN_BYTES } from "../_lib/guard";
import { resolvePrompts } from "../_lib/prompts";
import { rateLimited } from "../_lib/rate-limit";
import { advance, isStale } from "../_lib/session-store";
import { toView } from "../_lib/session-view";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_TEXT = 500;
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

const fail = jsonError;

export const POST = guarded(async (request: Request) => {
  if (rateLimited("turn", request)) {
    return fail("rate limited", 429);
  }
  if (declaredTooLarge(request, MAX_TURN_BYTES)) {
    return fail("request too large", 413);
  }
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return fail("expected multipart form data", 400);
  }
  const token = form.get("token");
  const state = typeof token === "string" ? verifyToken(token) : null;
  if (!state) {
    return fail("invalid token", 401);
  }
  if (isStale(state)) {
    return fail("stale session token", 409);
  }
  const factId = FACT_ORDER[state.factIndex];
  if (state.status !== "active" || !factId) {
    return fail("session is not active", 409);
  }

  const audio = form.get("audio");
  const text = form.get("text");
  const sample = form.get("sample");
  let transcript = "";
  let asrProvider = "text";
  let durationSec: number | null = null;
  let audioBlob: Blob | null = null;
  let textEn = "";

  if (audio instanceof Blob && audio.size === 0) {
    // Released before the recorder captured anything: treat as silence (R-FAIL-2).
    durationSec = 0;
    asrProvider = "none";
  } else if (audio instanceof Blob) {
    if (audio.size > MAX_AUDIO_BYTES) {
      return fail("audio too large", 413);
    }
    const asr = getAsr();
    if (!asr) {
      return fail("key not set", 503, "asr");
    }
    try {
      const result = await asr.transcribe(audio, {
        lang: state.lang,
        keyterms: asrKeyterms(factId, state.loan),
      });
      transcript = result.text;
      textEn = result.textEn;
      asrProvider = result.provider;
      durationSec = result.durationSec;
      audioBlob = audio;
    } catch {
      return fail("speech recognition failed", 502, "asr");
    }
  } else if (typeof text === "string") {
    transcript = text.trim().slice(0, MAX_TEXT);
  } else if (typeof sample === "string") {
    const found = findSample(sample);
    if (!found) {
      return fail("unknown sample", 400);
    }
    transcript = found.text;
    asrProvider = "sample";
  } else {
    return fail("send one of audio, text or sample", 400);
  }

  const lang = state.lang;
  const det = gradeDeterministic(factId, transcript, state.loan);
  const meaningProvider = getMeaning();
  const coaching = await getCoaching()
    .detect({ audio: audioBlob, transcript, lang })
    .catch(() => null);

  const gradeMeaning = async (): Promise<MeaningGrade> => {
    if (isDecisive(det, state.pendingReadback)) {
      return rulesMeaning(det, factId, state.loan);
    }
    return await meaningProvider.grade({
      factId,
      loan: state.loan,
      lang,
      transcript,
      deterministic: det,
    });
  };
  const [meaning, gloss] = await Promise.all([
    gradeMeaning(),
    textEn || transcript === ""
      ? Promise.resolve(textEn)
      : meaningProvider.translate(transcript, lang).catch(() => ""),
  ]);

  const grade = combine(det, meaning, {
    progress: state.facts[state.factIndex],
    pendingReadback: state.pendingReadback,
    durationSec,
    loan: state.loan,
  });
  const progress = state.facts[state.factIndex];
  const willReexplain =
    grade.verdict === "fail" && coaching === null && progress.failures + 1 < MAX_FAILURES;
  const reexplainText = willReexplain
    ? await meaningProvider
        .reexplain({
          factId,
          loan: state.loan,
          lang,
          attempt: progress.failures + 1,
          owed: grade.owed.length > 0 ? grade.owed : [...conceptsFor(factId)],
        })
        .catch(() => undefined)
    : undefined;
  const result = step(state, {
    type: "answer",
    reexplainText,
    transcript,
    textEn: gloss,
    grade,
    coaching,
    ts: new Date().toISOString(),
  });

  if (!advance(state, result.state)) {
    return fail("stale session token", 409);
  }
  const body: TurnResponse = {
    token: signState(result.state),
    view: toView(result.state),
    prompts: await resolvePrompts(result.say, result.state),
    officerNote: result.officerNote,
    lastVerdict: grade.verdict,
    heard: transcript,
    asrProvider,
  };
  return Response.json(body);
});
