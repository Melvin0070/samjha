// Usage: npx tsx --env-file=.env.local scripts/prerender-audio.ts [--force]
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { LINE_IDS, lineText } from "@/core/script";
import { sampleAnswers } from "@/core/samples";
import { FACT_ORDER, LANGS } from "@/core/types";
import { SPEAKERS } from "@/lib/config";
import { synthesizeSarvam, TTS_EXT } from "@/providers/tts-sarvam";

const PUBLIC_AUDIO = path.join(process.cwd(), "public", "audio");

async function render(
  apiKey: string,
  file: string,
  text: string,
  speaker: string,
  force: boolean,
): Promise<void> {
  if (!force && existsSync(file)) {
    return;
  }
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, Buffer.from(await synthesizeSarvam(apiKey, text, speaker)));
}

async function main(): Promise<void> {
  const apiKey = process.env.SARVAM_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("SARVAM_API_KEY is not set");
  }
  const force = process.argv.includes("--force");

  for (const lang of LANGS) {
    for (const lineId of LINE_IDS) {
      const file = path.join(PUBLIC_AUDIO, lang, `${lineId}.${TTS_EXT}`);
      await render(apiKey, file, lineText(lang, lineId), SPEAKERS.samjha, force);
    }
  }

  const seen = new Set<string>();
  for (const lang of LANGS) {
    for (const factId of FACT_ORDER) {
      for (const sample of sampleAnswers(factId, lang)) {
        if (seen.has(sample.id)) {
          continue;
        }
        seen.add(sample.id);
        const file = path.join(PUBLIC_AUDIO, "samples", `${sample.id}.${TTS_EXT}`);
        await render(apiKey, file, sample.text, SPEAKERS.sampleWoman, force);
      }
    }
  }
}

main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
