// Real-voice harness (T1): recorded clips through the app's recognisers and the
// same judge as /api/turn. Prints and writes counts and rates only: never a
// transcript, a file name or audio, because the clips are real people.
//
// Clip naming, in evals/real-voices/ (git-ignored):
//   <fact>.<lang>.<verdict>.<anything>.<ext>
//   e.g. instalment.hi.pass.speaker1-take2.webm
// fact: cash_in_hand | instalment | weeks | total | insurance | penalty
// lang: hi | bho | mai
// verdict: the verdict a fair judge should reach (pass, fail, partial, void, question, ...)

import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { FACT_ORDER, LANGS } from "@/core/types";
import type { FactId, Lang, Verdict } from "@/core/types";
import { hearAll } from "@/app/api/_lib/hear";
import { getAsrSources } from "@/providers/registry";
import type { AsrProvider } from "@/providers/types";
import { verdictOf } from "./judge";

const HERE = dirname(fileURLToPath(import.meta.url));
export const CLIPS_DIR = join(HERE, "real-voices");
const OUT = join(HERE, "real-voices-scorecard.md");
const REQ = "R-GUARD-2";
const PERCENT = 100;
const VERDICTS: readonly Verdict[] = ["pass", "fail", "partial", "readback", "void", "noise", "question", "disambiguate"];
const MIME: Record<string, string> = { ".mp3": "audio/mpeg", ".wav": "audio/wav", ".webm": "audio/webm", ".m4a": "audio/mp4", ".ogg": "audio/ogg" };

export interface ClipSpec {
  factId: FactId;
  lang: Lang;
  expect: Verdict;
}

/** Reads `<fact>.<lang>.<verdict>.<anything>.<ext>`; null when the name does not follow it. */
export function parseClipName(name: string): ClipSpec | null {
  const ext = extname(name).toLowerCase();
  if (!(ext in MIME)) return null;
  const [fact, lang, expect] = name.split(".");
  if (!FACT_ORDER.includes(fact as FactId) || !LANGS.includes(lang as Lang) || !VERDICTS.includes(expect as Verdict)) {
    return null;
  }
  return { factId: fact as FactId, lang: lang as Lang, expect: expect as Verdict };
}

export interface Tally {
  clips: number;
  skipped: number;
  unheard: number;
  right: number;
  /** The harmful direction: the judge passed a clip that should not pass. */
  wrongPasses: number;
  /** Clips that should pass but did not. */
  missedPasses: number;
  byExpect: Record<string, { clips: number; right: number }>;
}

export async function scoreClips(dir: string, recognisers: readonly AsrProvider[]): Promise<Tally> {
  const tally: Tally = { clips: 0, skipped: 0, unheard: 0, right: 0, wrongPasses: 0, missedPasses: 0, byExpect: {} };
  for (const name of readdirSync(dir).sort()) {
    if (name.startsWith(".")) continue;
    const spec = parseClipName(name);
    if (!spec) {
      tally.skipped += 1;
      continue;
    }
    const audio = new Blob([readFileSync(join(dir, name))], { type: MIME[extname(name).toLowerCase()] });
    const readings = await hearAll(recognisers, audio, { lang: spec.lang });
    if (readings.length === 0) {
      tally.unheard += 1;
      continue;
    }
    const { verdict } = verdictOf(spec.factId, readings.map((r) => r.text), readings[0]?.durationSec ?? null);
    tally.clips += 1;
    const group = tally.byExpect[spec.expect] ?? { clips: 0, right: 0 };
    group.clips += 1;
    if (verdict === spec.expect) {
      tally.right += 1;
      group.right += 1;
    }
    tally.byExpect[spec.expect] = group;
    if (verdict === "pass" && spec.expect !== "pass") tally.wrongPasses += 1;
    if (verdict !== "pass" && spec.expect === "pass") tally.missedPasses += 1;
  }
  return tally;
}

function pct(part: number, whole: number): string {
  return whole === 0 ? "n/a" : `${((part / whole) * PERCENT).toFixed(1)}%`;
}

export function report(tally: Tally, recognisers: readonly string[]): string {
  const shouldPass = tally.byExpect.pass?.clips ?? 0;
  return [
    "# Real-voice scorecard",
    "",
    `Recorded clips through ${recognisers.join(" and ")}, then the same guard and grader as the app (${REQ}). Counts only.`,
    "",
    "| measure | count | rate |",
    "|---|---:|---:|",
    `| scored clips | ${tally.clips} | |`,
    `| same verdict as labelled | ${tally.right} | ${pct(tally.right, tally.clips)} |`,
    `| passed when it should not | ${tally.wrongPasses} | ${pct(tally.wrongPasses, tally.clips - shouldPass)} |`,
    `| not passed when it should | ${tally.missedPasses} | ${pct(tally.missedPasses, shouldPass)} |`,
    `| not heard by any recogniser | ${tally.unheard} | |`,
    `| skipped, name not in the pattern | ${tally.skipped} | |`,
    "",
    "| labelled verdict | clips | same verdict |",
    "|---|---:|---:|",
    ...Object.entries(tally.byExpect)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([expect, g]) => `| ${expect} | ${g.clips} | ${pct(g.right, g.clips)} |`),
    "",
  ].join("\n");
}

async function main(): Promise<void> {
  const recognisers = getAsrSources();
  if (recognisers.length === 0) {
    process.stdout.write("key not set, skipped: the real-voice harness needs SARVAM_API_KEY or OPENAI_API_KEY\n");
    return;
  }
  const dir = process.argv[2] ?? CLIPS_DIR;
  const md = report(await scoreClips(dir, recognisers), recognisers.map((r) => r.name));
  writeFileSync(OUT, md);
  process.stdout.write(`${md}\n`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error: unknown) => {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  });
}
