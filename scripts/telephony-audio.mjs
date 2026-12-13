// Brings the pre-rendered clips to the phone line's format: 8 kHz mu-law, no header.
// Usage: node scripts/telephony-audio.mjs [--force] [--trim]   (needs ffmpeg on the PATH)
// --trim cuts leading silence of Samjha's lines (not the sample answers) to 30 ms (src/telephony/trim.ts), so a line starts at once.
//
// Samjha's lines go to public/audio-tel/{lang}/{lineId}.ulaw, which the call plays.
// The sample answers go to evals/fixtures/tel/{sampleId}.ulaw, which the call
// simulator speaks into the line, so the phone path is tested with no keys.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { trimLeadingSilence } from "../src/telephony/trim.ts";

const ROOT = process.cwd();
const SOURCE = path.join(ROOT, "public", "audio");
const LINES_OUT = path.join(ROOT, "public", "audio-tel");
const SAMPLES_OUT = path.join(ROOT, "evals", "fixtures", "tel");
const LINE_LANGS = ["hi", "bho", "mai"];
// A phone carries about 300 to 3400 Hz. Rumble below that only eats the codec's range.
const FILTER = "highpass=f=100,lowpass=f=3500";
const force = process.argv.includes("--force");
const trim = process.argv.includes("--trim");
const TEL_RATE = 8000;
const MAX_CLIP_BYTES = 64 * 1024 * 1024;

function fresh(source, target) {
  return !force && existsSync(target) && statSync(target).mtimeMs >= statSync(source).mtimeMs;
}

function convert(source, target, trimLead) {
  if (fresh(source, target)) {
    return false;
  }
  mkdirSync(path.dirname(target), { recursive: true });
  if (trimLead) {
    const raw = execFileSync("ffmpeg", [
      "-hide_banner", "-loglevel", "error", "-i", source,
      "-af", FILTER, "-ar", String(TEL_RATE), "-ac", "1", "-f", "s16le", "-",
    ], { maxBuffer: MAX_CLIP_BYTES });
    const pcm = new Int16Array(Uint8Array.from(raw).buffer);
    const kept = trimLeadingSilence(pcm, TEL_RATE);
    execFileSync("ffmpeg", [
      "-hide_banner", "-loglevel", "error", "-y",
      "-f", "s16le", "-ar", String(TEL_RATE), "-ac", "1", "-i", "-",
      "-f", "mulaw", target,
    ], { input: Buffer.from(kept.buffer, kept.byteOffset, kept.byteLength) });
    return true;
  }
  execFileSync("ffmpeg", [
    "-hide_banner", "-loglevel", "error", "-y",
    "-i", source,
    "-af", FILTER,
    "-ar", "8000", "-ac", "1",
    "-f", "mulaw", target,
  ]);
  return true;
}

function convertFolder(from, to, trimLead = false) {
  let written = 0;
  for (const name of readdirSync(from).filter((file) => file.endsWith(".mp3")).sort()) {
    const target = path.join(to, `${name.slice(0, -".mp3".length)}.ulaw`);
    if (convert(path.join(from, name), target, trimLead)) {
      written += 1;
    }
  }
  return written;
}

let written = 0;
for (const lang of LINE_LANGS) {
  written += convertFolder(path.join(SOURCE, lang), path.join(LINES_OUT, lang), trim);
}
written += convertFolder(path.join(SOURCE, "samples"), SAMPLES_OUT);
process.stdout.write(`wrote ${written} phone clips\n`);
