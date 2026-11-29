// Keyed eval: the committed answer clips through both real recognisers, then the
// same guard and grader the API uses. It measures what the text suites cannot:
// whether real recognition reproduces the verdict each clip's script earns.
// Needs both speech keys and the network, so it is run by hand, not gated in CI.

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { combine, gradeDeterministic, rulesMeaning } from "@/core/grader";
import { agree, guardVerdict } from "@/core/guard";
import { SEED_LOAN } from "@/core/loan";
import { findSample, sampleAnswers } from "@/core/samples";
import { FACT_ORDER, LANGS } from "@/core/types";
import type { FactId, FactProgress, Lang, Verdict } from "@/core/types";
import { openaiAsr } from "@/providers/asr-openai";
import { sarvamAsr } from "@/providers/asr-sarvam";
import { heuristicEvidence } from "@/providers/coaching";
import type { AsrProvider } from "@/providers/types";

const HERE = dirname(fileURLToPath(import.meta.url));
const CLIPS = join(HERE, "..", "public", "audio", "samples");
const REQ = "R-GUARD-2";
const PARALLEL = 4;
const PERCENT = 100;
const MEDIAN = 0.5;
const P90 = 0.9;

interface Reading {
  text: string;
  ms: number;
  durationSec: number | null;
}

interface Row {
  id: string;
  factId: FactId;
  lang: Lang;
  expect: Verdict;
  got: Verdict | "error";
  agreement: string;
  readings: string[];
  ms: number[];
  durationSec: number | null;
}

function freshProgress(factId: FactId): FactProgress {
  return { factId, status: "pending", failures: 0, conceptsPassed: [] };
}

/** The verdict the API would reach from these readings, with the keyless meaning check. */
function verdictOf(factId: FactId, texts: readonly string[], durationSec: number | null): { verdict: Verdict; agreement: string } {
  const [first, second] = texts;
  const det = gradeDeterministic(factId, first ?? "", SEED_LOAN);
  const secondDet = second === undefined ? null : gradeDeterministic(factId, second, SEED_LOAN);
  const agreement = agree(det, secondDet);
  if (texts.some((t) => heuristicEvidence(t) !== null) || det.coachingCue) {
    return { verdict: "void", agreement };
  }
  const grade = combine(det, rulesMeaning(det, factId, SEED_LOAN), {
    progress: freshProgress(factId),
    pendingReadback: null,
    durationSec,
    loan: SEED_LOAN,
  });
  return { verdict: guardVerdict(grade, agreement, { factId, pendingReadback: null }).verdict, agreement };
}

/** A recogniser that times out once usually answers the second time; a clip is dropped only after that. */
async function hear(recogniser: AsrProvider, audio: Blob, lang: Lang): Promise<Reading> {
  const attempt = async (): Promise<Reading> => {
    const startedAt = performance.now();
    const result = await recogniser.transcribe(audio, { lang });
    return { text: result.text, ms: Math.round(performance.now() - startedAt), durationSec: result.durationSec };
  };
  try {
    return await attempt();
  } catch {
    return await attempt();
  }
}

async function runClip(id: string, factId: FactId, lang: Lang, recognisers: readonly AsrProvider[]): Promise<Row> {
  const script = findSample(id)?.text ?? "";
  // What the clip's own script earns when both recognisers hear it perfectly.
  const expect = verdictOf(factId, [script, script], null).verdict;
  try {
    const audio = new Blob([readFileSync(join(CLIPS, `${id}.mp3`))], { type: "audio/mpeg" });
    const readings = await Promise.all(recognisers.map((r) => hear(r, audio, lang)));
    const { verdict, agreement } = verdictOf(
      factId,
      readings.map((r) => r.text),
      readings[0]?.durationSec ?? null,
    );
    const durationSec = readings[0]?.durationSec ?? null;
    return { id, factId, lang, expect, got: verdict, agreement, readings: readings.map((r) => r.text), ms: readings.map((r) => r.ms), durationSec };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return { id, factId, lang, expect, got: "error", agreement: reason, readings: [], ms: [], durationSec: null };
  }
}

async function pooled<T, R>(items: readonly T[], size: number, run: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = [];
  let next = 0;
  const worker = async (): Promise<void> => {
    while (next < items.length) {
      const at = next;
      next += 1;
      results[at] = await run(items[at]);
    }
  };
  await Promise.all(Array.from({ length: size }, worker));
  return results;
}

function pct(part: number, whole: number): string {
  return whole === 0 ? "n/a" : `${((part / whole) * PERCENT).toFixed(1)}%`;
}

function quantile(values: readonly number[], q: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))] ?? 0;
}

function breakdown(rows: readonly Row[], keyOf: (row: Row) => string, label: string): string[] {
  const keys = [...new Set(rows.map(keyOf))].sort();
  const lines = [`| ${label} | same verdict | recognisers agree | clips |`, "|---|---:|---:|---:|"];
  for (const key of keys) {
    const group = rows.filter((row) => keyOf(row) === key);
    const right = group.filter((row) => row.got === row.expect).length;
    const agreed = group.filter((row) => row.agreement === "agree").length;
    lines.push(`| ${key} | ${pct(right, group.length)} | ${pct(agreed, group.length)} | ${group.length} |`);
  }
  return lines;
}

async function main(): Promise<void> {
  const sarvamKey = process.env.SARVAM_API_KEY?.trim() ?? "";
  const openaiKey = process.env.OPENAI_API_KEY?.trim() ?? "";
  if (sarvamKey === "" || openaiKey === "") {
    process.stdout.write("key not set, skipped: the audio eval needs SARVAM_API_KEY and OPENAI_API_KEY\n");
    return;
  }
  const recognisers = [sarvamAsr(sarvamKey), openaiAsr(openaiKey)];
  const clips: { id: string; factId: FactId; lang: Lang }[] = [];
  for (const factId of FACT_ORDER) {
    for (const lang of LANGS) {
      for (const sample of sampleAnswers(factId, lang)) {
        clips.push({ id: sample.id, factId, lang });
      }
    }
  }
  const all = await pooled(clips, PARALLEL, (clip) => runClip(clip.id, clip.factId, clip.lang, recognisers));
  // A clip a recogniser never answered says nothing about the pipeline, so it is listed, not scored.
  const unheard = all.filter((row) => row.got === "error");
  const rows = all.filter((row) => row.got !== "error");
  const misses = rows.filter((row) => row.got !== row.expect);
  // The harmful direction: real recognition passing a clip whose script does not.
  const wrongPasses = misses.filter((row) => row.got === "pass");
  const names = recognisers.map((r) => r.name);

  const md = [
    "# Audio eval scorecard",
    "",
    `Committed answer clips through ${names.join(" and ")}, then the guard and grader (${REQ}). "Same verdict" means real recognition reached the verdict the clip's own script earns. The clips are synthetic speech, so this is a floor check on the pipeline, not field accuracy.`,
    "",
    ...breakdown(rows, () => "all", "clips"),
    "",
    ...breakdown(rows, (row) => row.lang, "language"),
    "",
    ...breakdown(rows, (row) => row.factId, "fact"),
    "",
    "## Recogniser time per clip",
    "",
    "| recogniser | median | p90 |",
    "|---|---:|---:|",
    ...names.map((name, i) => {
      const times = rows.map((row) => row.ms[i]).filter((ms): ms is number => ms !== undefined);
      return `| ${name} | ${quantile(times, MEDIAN)} ms | ${quantile(times, P90)} ms |`;
    }),
    "",
    `## Not scored: a recogniser did not answer (${unheard.length})`,
    "",
    ...(unheard.length === 0 ? ["None."] : unheard.map((row) => `- \`${row.id}\` ${row.agreement}`)),
    "",
    `## Passed when the script does not (${wrongPasses.length})`,
    "",
    ...(wrongPasses.length === 0 ? ["None."] : wrongPasses.map((row) => `- \`${row.id}\` expected ${row.expect}`)),
    "",
    `## Different verdict (${misses.length})`,
    "",
    ...(misses.length === 0
      ? ["None."]
      : misses.map((row) => `- \`${row.id}\` expected ${row.expect}, got ${row.got} (${row.agreement}, ${row.durationSec ?? "?"} s): ${row.readings.join(" | ")}`)),
    "",
  ].join("\n");

  writeFileSync(join(HERE, "audio-scorecard.md"), md);
  process.stdout.write(`${md}\n`);
  if (wrongPasses.length > 0) {
    process.exitCode = 1;
  }
}

main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? (error.stack ?? error.message) : String(error)}\n`);
  process.exitCode = 1;
});
