// Renders the notice every call opens with, in each language, to the phone line's format.
// Run: npm run tel:notice [-- --force]   (a paid call to Sarvam; needs ffmpeg on the PATH)

import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { LANGS } from "@/core/types";
import { SPEAKERS } from "@/lib/config";
import { synthesizeSarvam, TTS_EXT } from "@/providers/tts-sarvam";
import { NOTICE_LINE, NOTICE_TEXT } from "@/telephony/notice";

// The same band as scripts/telephony-audio.mjs gives the other lines.
const FILTER = "highpass=f=100,lowpass=f=3500";

async function main(): Promise<void> {
  const apiKey = process.env.SARVAM_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("SARVAM_API_KEY is not set");
  }
  const force = process.argv.includes("--force");
  const work = mkdtempSync(path.join(tmpdir(), "tel-notice-"));
  for (const lang of LANGS) {
    const target = path.join(process.cwd(), "public", "audio-tel", lang, `${NOTICE_LINE}.ulaw`);
    if (!force && existsSync(target)) {
      continue;
    }
    const source = path.join(work, `${lang}.${TTS_EXT}`);
    writeFileSync(source, Buffer.from(await synthesizeSarvam(apiKey, NOTICE_TEXT[lang], SPEAKERS.samjha)));
    execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-i", source, "-af", FILTER, "-ar", "8000", "-ac", "1", "-f", "mulaw", target]);
    process.stdout.write(`${lang}: ${target}\n`);
  }
}

main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
