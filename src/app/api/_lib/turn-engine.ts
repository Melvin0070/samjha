import { combine, conceptsFor, gradeDeterministic, rulesMeaning } from "@/core/grader";
import { agree, guardVerdict, type Heard, lateMeaningVerdict } from "@/core/guard";
import { findSample } from "@/core/samples";
import { demoSigningAnswer, isSeedTerms } from "@/core/signing-demo";
import { MAX_FAILURES, step } from "@/core/session";
import { FACT_ORDER } from "@/core/types";
import type {
  AnswerChannel,
  DeterministicGrade,
  GradeResult,
  MeaningGrade,
  SessionState,
  StepResult,
  Verdict,
} from "@/core/types";
import type { Prompt } from "@/lib/api-types";
import { rulesProvider } from "@/providers/meaning-rules";
import { getAsrSources, getCoaching, getMeaning } from "@/providers/registry";
import { within } from "./budget";
import { hearAll } from "./hear";
import { resolvePrompts } from "./prompts";

// One judge for every channel. The app's /api/turn and the phone call both hand
// her answer to `gradeTurn`; neither grades anything itself (R-GUARD-1).

const MAX_TEXT = 500;
/**
 * Each heard character is stored three times in the signed token (transcript and both
 * readings); uncapped, a chatty check outgrows the token before the 100-turn cap ends it.
 * Real answers are a few dozen characters.
 */
const MAX_HEARD = 300;
const MAX_AUDIO_BYTES = 2 * 1024 * 1024;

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

/** Her answer, however it arrived. An empty clip is silence (R-FAIL-2). */
export type Answer =
  | { kind: "audio"; audio: Blob; channel?: "voice" | "phone"; overSamjha?: boolean }
  | { kind: "text"; text: string }
  | { kind: "sample"; id: string };

export interface TurnRefusal {
  ok: false;
  error: string;
  status: number;
  layer?: string;
}

export interface TurnGraded {
  ok: true;
  /** The session after this answer and the lines to say; nothing is committed by the engine. */
  result: StepResult;
  prompts: Prompt[];
  grade: GradeResult;
  heard: string;
  asrProvider: string;
  /** Each recogniser's reading; null for typed text, which has no second reading. */
  sources: Heard[] | null;
  /** How long the recognisers and the grading took. */
  timings: { hearMs: number; gradeMs: number };
}

interface Hearing {
  transcript: string;
  textEn: string;
  asrProvider: string;
  durationSec: number | null;
  audio: Blob | null;
  sources: Heard[] | null;
  channel: AnswerChannel;
}

const refuse = (error: string, status: number, layer?: string): TurnRefusal => ({ ok: false, error, status, layer });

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

async function hearAudio(audio: Blob, state: SessionState, channel: "voice" | "phone"): Promise<Hearing | TurnRefusal> {
  if (audio.size === 0) {
    // The clip came out empty: treat as silence (R-FAIL-2).
    return { transcript: "", textEn: "", asrProvider: "none", durationSec: 0, audio: null, sources: null, channel };
  }
  if (audio.size > MAX_AUDIO_BYTES) {
    return refuse("audio too large", 413);
  }
  const recognisers = getAsrSources();
  if (recognisers.length === 0) {
    return refuse("key not set", 503, "asr");
  }
  const readings = await hearAll(recognisers, audio, { lang: state.lang });
  const primary = readings[0];
  if (!primary) {
    return refuse("speech recognition failed", 502, "asr");
  }
  return {
    transcript: primary.text.slice(0, MAX_HEARD),
    textEn: primary.textEn.slice(0, MAX_HEARD),
    asrProvider: primary.provider,
    durationSec: primary.durationSec,
    audio,
    sources: readings.map((r) => ({ provider: r.provider, text: r.text.slice(0, MAX_HEARD) })),
    channel,
  };
}

/** The signing check's what-if case stands in for the penalty question while that fact is pending (R-FACT-6). */
export function whatIfOpen(state: SessionState): boolean {
  const signing = state.signing;
  const progress = state.facts[state.factIndex];
  return signing?.understanding === true && signing.phase === "terms" && signing.probe === undefined &&
    progress?.factId === "penalty" && progress.status === "pending";
}

function hearSample(id: string, state: SessionState): Hearing | TurnRefusal {
  const fixture = demoSigningAnswer(state, id);
  if (fixture) {
    return {
      transcript: fixture.text, textEn: "", asrProvider: "sample", durationSec: null, audio: null, channel: "sample",
      sources: [
        { provider: "fixture primary", text: fixture.text },
        { provider: "fixture witness", text: fixture.text },
      ],
    };
  }
  const found = findSample(id);
  const current = state.facts[state.factIndex]?.factId;
  const whatIfSample = found?.id.startsWith("whatif.") === true;
  if (!found || !isSeedTerms(state.loan) || found.lang !== state.lang || found.factId !== current || state.signing?.phase === "consent" ||
    whatIfSample !== whatIfOpen(state)) {
    return refuse("sample does not belong to this check step", 400);
  }
  return {
    transcript: found.text,
    textEn: "",
    asrProvider: "sample",
    durationSec: null,
    audio: null,
    channel: "sample",
    sources: [
      { provider: "sarvam (recorded)", text: found.text },
      { provider: "openai (recorded)", text: found.altText ?? found.text },
    ],
  };
}

function hear(answer: Answer, state: SessionState): Promise<Hearing | TurnRefusal> | Hearing | TurnRefusal {
  switch (answer.kind) {
    case "audio":
      return hearAudio(answer.audio, state, answer.channel ?? "voice");
    case "sample":
      return hearSample(answer.id, state);
    case "text":
      // Typed text has no second reading; it is the officer's fallback and is not guarded.
      return {
        transcript: answer.text.trim().slice(0, MAX_TEXT),
        textEn: "",
        asrProvider: "text",
        durationSec: null,
        audio: null,
        sources: null,
        channel: "typed",
      };
    default:
      return refuse("send one of audio, text or sample", 400);
  }
}

/**
 * Hears and grades one answer against the fact the session is on, and steps the
 * session. The caller commits the result (or drops it): until then nothing has changed.
 */
export async function gradeTurn(state: SessionState, answer: Answer): Promise<TurnGraded | TurnRefusal> {
  const factId = FACT_ORDER[state.factIndex];
  if (state.status !== "active" || !factId) {
    return refuse("session is not active", 409);
  }
  const startedAt = performance.now();
  const heard = await hear(answer, state);
  if ("ok" in heard) {
    return heard;
  }
  const { transcript, textEn, asrProvider, durationSec, audio, sources, channel } = heard;

  const heardAt = performance.now();
  const lang = state.lang;
  const overSamjha = answer.kind === "audio" && answer.overSamjha === true;
  const det = gradeDeterministic(factId, transcript, state.loan, overSamjha);
  const second = sources?.[1];
  const secondDet = second ? gradeDeterministic(factId, second.text, state.loan, overSamjha) : null;
  const meaningProvider = getMeaning();
  // A prompt caught by either recogniser voids the attempt.
  const detectCoaching = (text: string) =>
    getCoaching()
      .detect({ audio, transcript: text, lang })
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
  const takingChoice = state.signing?.phase === "consent";
  // Understanding questions are read by fixed rules only; no meaning model is asked (R-FACT-8).
  const ruledOnly = takingChoice || state.signing?.probe !== undefined || whatIfOpen(state);
  const canReexplain = !state.signing && coaching === null && progress.failures + 1 < MAX_FAILURES;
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
    textEn || transcript === "" || state.signing !== undefined || channel === "sample"
      ? Promise.resolve(textEn)
      : within(meaningProvider.translate(transcript, lang).catch(() => ""), GLOSS_BUDGET_MS, "");

  const settledByRules = ruledOnly || channel === "sample" || isDecisive(det) || MEANING_FREE.has(bestCase.verdict);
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
  const grade: GradeResult = late ? { ...ruled, verdict: late.verdict, reason: late.reason ?? ruled.reason } : ruled;
  const willReexplain = grade.verdict === "fail" && canReexplain;
  const [reexplainText, gloss] = await Promise.all([
    willReexplain ? (earlyReexplain ?? reexplain(grade.owed)) : undefined,
    glossing,
  ]);
  const result = step(state, {
    type: "answer",
    reexplainText,
    transcript,
    textEn: gloss,
    grade,
    channel,
    sources: sources ?? undefined,
    coaching,
    ts: new Date().toISOString(),
  });

  const logged = result.state.ledger.findLast((entry) => entry.speaker === "borrower");
  const declined = result.state.status === "declined";
  const choiceVerdict = takingChoice ? logged?.verdict : undefined;
  return {
    ok: true,
    result,
    prompts: await resolvePrompts(result.say, result.state),
    grade: choiceVerdict ? { ...grade, verdict: choiceVerdict, reason: "Insurance choice" } : grade,
    heard: declined ? (logged?.textOrig ?? "") : transcript,
    asrProvider,
    sources: declined ? null : sources,
    timings: { hearMs: Math.round(heardAt - startedAt), gradeMs: Math.round(gradedAt - heardAt) },
  };
}
