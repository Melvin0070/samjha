import { SEED_LOAN } from "@/core/loan";
import { findSample, misheardId, sampleAnswers, whatIfSamples } from "@/core/samples";
import { signingSample } from "@/core/signing-samples";
import { FACT_ORDER, LANGS } from "@/core/types";
import type { FactId, Lang } from "@/core/types";
import type { SampleAnswer } from "@/lib/api-types";
import { guarded } from "../_lib/guard";
import { publicUrlIfExists } from "../_lib/public-files";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = guarded(async (request: Request) => {
  const params = new URL(request.url).searchParams;
  const fact = params.get("fact");
  const lang = params.get("lang");
  if (!FACT_ORDER.includes(fact as FactId) || !LANGS.includes(lang as Lang)) {
    return Response.json({ error: "fact and lang are required" }, { status: 400 });
  }
  // During the insurance choice and the revised recheck the tray offers that step's own answer.
  const phase = params.get("phase");
  if (phase === "consent" || phase === "recheck") {
    const sample = signingSample(lang as Lang, phase);
    const answer: SampleAnswer = {
      id: sample.id,
      label: phase === "consent" ? "Refuses insurance" : "Revised cash in hand",
      kind: "correct",
      text: sample.text,
      audioUrl: publicUrlIfExists(sample.audioUrl),
    };
    return Response.json([answer]);
  }
  // The sample answers and their recordings are of the seed loan's figures only.
  const loanId = params.get("loan") ?? SEED_LOAN.id;
  if (loanId !== SEED_LOAN.id) {
    return Response.json([]);
  }
  // R-FACT-6: in the signing check the penalty is asked as a what-if case with its own answers.
  const whatIf = fact === "penalty" && params.get("phase") === "whatif";
  const listed = whatIf ? whatIfSamples(lang as Lang) : sampleAnswers(fact as FactId, lang as Lang);
  const samples: SampleAnswer[] = listed.map((s) => ({
    ...s,
    audioUrl: publicUrlIfExists(`/audio/samples/${s.id}.mp3`),
  }));
  if (fact === "instalment") {
    const misheard = findSample(misheardId(lang as Lang));
    if (misheard) {
      samples.push({
        id: misheard.id,
        label: misheard.label,
        kind: misheard.kind,
        text: misheard.text,
        altText: misheard.altText,
        audioUrl: publicUrlIfExists(`/audio/samples/${misheard.audioId}.mp3`),
      });
    }
  }
  return Response.json(samples);
});
