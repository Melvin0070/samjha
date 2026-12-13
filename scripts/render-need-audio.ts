// Renders the clips for her stated need and the private check (R-NEED-2, R-NEED-4, R-NEED-7)
// in the Sarvam voice of the rest of the check. Paid: run only when asked.
// Usage: envkit run -- npx tsx scripts/render-need-audio.ts [--force]
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { signingPromptClip } from "@/app/api/_lib/prompt-clip";
import { SEED_LOAN } from "@/core/loan";
import { NEED_LINES, needText, PRIVATE_LINES, SEED_HOUSEHOLD, SEED_NEED } from "@/core/need";
import { LANGS } from "@/core/types";
import { SPEAKERS } from "@/lib/config";
import { synthesizeSarvam } from "@/providers/tts-sarvam";

const PUBLIC = path.join(process.cwd(), "public");

async function main(): Promise<void> {
  const apiKey = process.env.SARVAM_API_KEY?.trim();
  if (!apiKey) throw new Error("SARVAM_API_KEY is not set");
  const force = process.argv.includes("--force");
  const jobs: { file: string; text: string }[] = [];
  for (const lang of LANGS) {
    for (const line of NEED_LINES) {
      // The household figures are never pre-rendered to a public file (P-PRIV-2).
      if (PRIVATE_LINES.includes(line)) continue;
      const text = needText(lang, SEED_LOAN, line, SEED_NEED, SEED_HOUSEHOLD);
      jobs.push({ file: path.join(PUBLIC, signingPromptClip(lang, text)), text });
    }
  }
  let rendered = 0;
  for (const job of jobs) {
    if (!force && existsSync(job.file)) continue;
    await mkdir(path.dirname(job.file), { recursive: true });
    await writeFile(job.file, Buffer.from(await synthesizeSarvam(apiKey, job.text, SPEAKERS.samjha, "wav")));
    rendered += 1;
  }
  process.stdout.write(`Rendered ${rendered} of ${jobs.length} need clips.\n`);
}

main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
