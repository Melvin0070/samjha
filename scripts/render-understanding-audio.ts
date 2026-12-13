// Renders the clips for the signing check's understanding questions (R-FACT-8) and the
// what-if sample answers in the same Sarvam voices as the rest of the check. Paid: run only when asked.
// Usage: envkit run -- npm run audio:understanding [-- --force]
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { signingPromptClip } from "@/app/api/_lib/prompt-clip";
import { SEED_LOAN } from "@/core/loan";
import { whatIfSamples } from "@/core/samples";
import { LANGS } from "@/core/types";
import { understandingText, UNDERSTANDING_LINES } from "@/core/understanding";
import { SPEAKERS } from "@/lib/config";
import { synthesizeSarvam } from "@/providers/tts-sarvam";

/** The what-if is asked for two, three and four missed weeks. */
const WHATIF_CASES = [2, 3, 4];
const PUBLIC = path.join(process.cwd(), "public");

async function main(): Promise<void> {
  const apiKey = process.env.SARVAM_API_KEY?.trim();
  if (!apiKey) throw new Error("SARVAM_API_KEY is not set");
  const force = process.argv.includes("--force");
  const revised = { ...SEED_LOAN, id: `${SEED_LOAN.id}-r1`, insurancePremium: 0, cashInHand: SEED_LOAN.principal - SEED_LOAN.fee };
  const jobs: { file: string; text: string; voice: string; format: "wav" | "mp3" }[] = [];
  for (const lang of LANGS) {
    const texts = new Set<string>();
    for (const line of UNDERSTANDING_LINES) {
      if (line === "whatIf") for (const n of WHATIF_CASES) texts.add(understandingText(lang, SEED_LOAN, line, n));
      else texts.add(understandingText(lang, line === "costAfter" ? revised : SEED_LOAN, line));
    }
    for (const text of texts) jobs.push({ file: path.join(PUBLIC, signingPromptClip(lang, text)), text, voice: SPEAKERS.samjha, format: "wav" });
    for (const sample of whatIfSamples(lang)) {
      jobs.push({ file: path.join(PUBLIC, "audio", "samples", `${sample.id}.mp3`), text: sample.text.replace("…", ", "), voice: SPEAKERS.sampleWoman, format: "mp3" });
    }
  }
  let rendered = 0;
  for (const job of jobs) {
    if (!force && existsSync(job.file)) continue;
    await mkdir(path.dirname(job.file), { recursive: true });
    await writeFile(job.file, Buffer.from(await synthesizeSarvam(apiKey, job.text, job.voice, job.format)));
    rendered += 1;
  }
  process.stdout.write(`Rendered ${rendered} of ${jobs.length} understanding clips.\n`);
}

main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
