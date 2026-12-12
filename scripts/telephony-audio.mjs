// Brings the pre-rendered clips to the phone line's format: 8 kHz mu-law, no header.
// Usage: node scripts/telephony-audio.mjs [--force]   (needs ffmpeg on the PATH)
//
// Samjha's lines go to public/audio-tel/{lang}/{lineId}.ulaw, which the call plays.
// The sample answers go to evals/fixtures/tel/{sampleId}.ulaw, which the call
// simulator speaks into the line, so the phone path is tested with no keys.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, statSync } from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const SOURCE = path.join(ROOT, "public", "audio");
const LINES_OUT = path.join(ROOT, "public", "audio-tel");
const SAMPLES_OUT = path.join(ROOT, "evals", "fixtures", "tel");
const LINE_LANGS = ["hi", "bho", "mai"];
// A phone carries about 300 to 3400 Hz. Rumble below that only eats the codec's range.
const FILTER = "highpass=f=100,lowpass=f=3500";
const force = process.argv.includes("--force");

function fresh(source, target) {
  return !force && existsSync(target) && statSync(target).mtimeMs >= statSync(source).mtimeMs;
}

function convert(source, target) {
  if (fresh(source, target)) {
    return false;
  }
  mkdirSync(path.dirname(target), { recursive: true });
  execFileSync("ffmpeg", [
    "-hide_banner", "-loglevel", "error", "-y",
    "-i", source,
    "-af", FILTER,
    "-ar", "8000", "-ac", "1",
    "-f", "mulaw", target,
  ]);
  return true;
}

function convertFolder(from, to) {
  let written = 0;
  for (const name of readdirSync(from).filter((file) => file.endsWith(".mp3")).sort()) {
    const target = path.join(to, `${name.slice(0, -".mp3".length)}.ulaw`);
    if (convert(path.join(from, name), target)) {
      written += 1;
    }
  }
  return written;
}

let written = 0;
for (const lang of LINE_LANGS) {
  written += convertFolder(path.join(SOURCE, lang), path.join(LINES_OUT, lang));
}
written += convertFolder(path.join(SOURCE, "samples"), SAMPLES_OUT);
process.stdout.write(`wrote ${written} phone clips\n`);
