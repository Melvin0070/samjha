// Records the signing check's closing lines that the offline render never reaches
// (it walks only the refusal), in the voice the worker would otherwise speak them in live.
// Run: npm run tel:closings [-- --force]   (a paid call to OpenAI; needs OPENAI_API_KEY)

import { createHash } from "node:crypto";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { SEED_LOAN } from "@/core/loan";
import { signingLine } from "@/core/signing-lines";
import { LANGS } from "@/core/types";
import { mulawDecode, mulawEncode, TEL_RATE } from "@/telephony/audio";
import { SIGNING_CLOSINGS } from "@/telephony/clips";
import { openAiSpeak } from "@/telephony/speak";
import { trimLeadingSilence } from "@/telephony/trim";

// One attempt has the live call's four-second budget; a render can afford to ask again.
const ATTEMPTS = 3;

async function main(): Promise<void> {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("OPENAI_API_KEY is not set");
  }
  const force = process.argv.includes("--force");
  const speak = openAiSpeak({
    apiKey,
    model: process.env.TEL_TTS_MODEL?.trim() || "gpt-4o-mini-tts",
    voice: process.env.TEL_TTS_VOICE?.trim() || "marin",
  });
  for (const lang of LANGS) {
    const folder = path.join(process.cwd(), "public", "audio-tel", "signing", lang);
    mkdirSync(folder, { recursive: true });
    for (const line of SIGNING_CLOSINGS) {
      const { text } = signingLine(lang, SEED_LOAN, line);
      const target = path.join(folder, `${createHash("sha256").update(text).digest("hex")}.ulaw`);
      if (!force && existsSync(target)) {
        continue;
      }
      let audio: Uint8Array | null = null;
      for (let attempt = 0; attempt < ATTEMPTS && !audio; attempt += 1) {
        audio = await speak(text, lang);
      }
      if (!audio) {
        throw new Error(`No speech came back for ${lang}/${line}`);
      }
      writeFileSync(target, mulawEncode(trimLeadingSilence(mulawDecode(audio), TEL_RATE)));
      process.stdout.write(`${lang}/${line}: ${path.relative(process.cwd(), target)}\n`);
    }
  }
}

main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
