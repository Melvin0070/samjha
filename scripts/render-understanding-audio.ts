// Renders the clips for the signing check's understanding questions (R-FACT-8) and the
// what-if sample answers with OpenAI speech. Paid: run only when asked.
// Usage: envkit run -- npm run audio:understanding [-- --force]
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { signingPromptClip } from "@/app/api/_lib/prompt-clip";
import { SEED_LOAN } from "@/core/loan";
import { whatIfSamples } from "@/core/samples";
import { LANGS } from "@/core/types";
import { understandingText, UNDERSTANDING_LINES } from "@/core/understanding";

const ENDPOINT = "https://api.openai.com/v1/audio/speech";
const MODEL = process.env.TTS_MODEL?.trim() || "gpt-4o-mini-tts";
const SAMJHA_VOICE = "marin";
const SAMPLE_VOICE = "coral";
const INSTRUCTIONS = "Speak slowly and warmly, as a patient village bank helper, in a North Indian accent.";
/** The what-if is asked for two, three and four missed weeks. */
const WHATIF_CASES = [2, 3, 4];
const PUBLIC = path.join(process.cwd(), "public");

async function speak(apiKey: string, text: string, voice: string, format: "wav" | "mp3"): Promise<Buffer> {
  const response = await fetch(ENDPOINT, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model: MODEL, voice, input: text, instructions: INSTRUCTIONS, response_format: format }),
  });
  if (!response.ok) throw new Error(`OpenAI speech failed: ${response.status}`);
  return Buffer.from(await response.arrayBuffer());
}

async function main(): Promise<void> {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) throw new Error("OPENAI_API_KEY is not set");
  const force = process.argv.includes("--force");
  const revised = { ...SEED_LOAN, id: `${SEED_LOAN.id}-r1`, insurancePremium: 0, cashInHand: SEED_LOAN.principal - SEED_LOAN.fee };
  const jobs: { file: string; text: string; voice: string; format: "wav" | "mp3" }[] = [];
  for (const lang of LANGS) {
    const texts = new Set<string>();
    for (const line of UNDERSTANDING_LINES) {
      if (line === "whatIf") for (const n of WHATIF_CASES) texts.add(understandingText(lang, SEED_LOAN, line, n));
      else texts.add(understandingText(lang, line === "costAfter" ? revised : SEED_LOAN, line));
    }
    for (const text of texts) jobs.push({ file: path.join(PUBLIC, signingPromptClip(lang, text)), text, voice: SAMJHA_VOICE, format: "wav" });
    for (const sample of whatIfSamples(lang)) {
      jobs.push({ file: path.join(PUBLIC, "audio", "samples", `${sample.id}.mp3`), text: sample.text.replace("…", ", "), voice: SAMPLE_VOICE, format: "mp3" });
    }
  }
  let rendered = 0;
  for (const job of jobs) {
    if (!force && existsSync(job.file)) continue;
    await mkdir(path.dirname(job.file), { recursive: true });
    await writeFile(job.file, await speak(apiKey, job.text, job.voice, job.format));
    rendered += 1;
  }
  process.stdout.write(`Rendered ${rendered} of ${jobs.length} understanding clips.\n`);
}

main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
