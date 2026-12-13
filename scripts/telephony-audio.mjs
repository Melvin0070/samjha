// Brings the pre-rendered clips to the phone line's format: 8 kHz mu-law, no header.
// Usage: node scripts/telephony-audio.mjs [--force]   (needs ffmpeg on the PATH)
// Samjha's lines lose their leading silence (src/telephony/trim.ts), so a line starts at once.
// A line with no source here, such as the call notice, is trimmed where it lies.
//
// Samjha's lines go to public/audio-tel/{lang}/{lineId}.ulaw, which the call plays.
// The signing check's lines go to public/audio-tel/signing/{lang}/{hash of the words}.ulaw.
// The sample answers go to evals/fixtures/tel/{sampleId}.ulaw, which the call
// simulator speaks into the line, so the phone path is tested with no keys.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { CALLBACK_UNAVAILABLE_LINE, CALLBACK_UNAVAILABLE_TEXT } from "../src/telephony/callback-unavailable.ts";
import { trimLeadingSilence } from "../src/telephony/trim.ts";

const ROOT = process.cwd();
const SOURCE = path.join(ROOT, "public", "audio");
const SIGNING = path.join(SOURCE, "signing");
const LINES_OUT = path.join(ROOT, "public", "audio-tel");
const SAMPLES_OUT = path.join(ROOT, "evals", "fixtures", "tel");
const LINE_LANGS = ["hi", "bho", "mai"];
// A phone carries about 300 to 3400 Hz. Rumble below that only eats the codec's range.
const FILTER = "highpass=f=100,lowpass=f=3500";
const force = process.argv.includes("--force");
const TEL_RATE = 8000;
const MAX_CLIP_BYTES = 64 * 1024 * 1024;
const QUIET = ["-hide_banner", "-loglevel", "error"];
const RAW = ["-f", "s16le", "-ar", String(TEL_RATE), "-ac", "1"];

function writeTrimmed(raw, target) {
  const pcm = new Int16Array(Uint8Array.from(raw).buffer);
  const kept = trimLeadingSilence(pcm, TEL_RATE);
  execFileSync("ffmpeg", [...QUIET, "-y", ...RAW, "-i", "-", "-f", "mulaw", target], {
    input: Buffer.from(kept.buffer, kept.byteOffset, kept.byteLength),
  });
  return kept.length !== pcm.length;
}

function fresh(source, target) {
  return !force && existsSync(target) && statSync(target).mtimeMs >= statSync(source).mtimeMs;
}

function convert(source, target, trimLead) {
  if (fresh(source, target)) {
    return false;
  }
  mkdirSync(path.dirname(target), { recursive: true });
  if (trimLead) {
    const raw = execFileSync("ffmpeg", [...QUIET, "-i", source, "-af", FILTER, "-ar", String(TEL_RATE), "-ac", "1", "-f", "s16le", "-"], { maxBuffer: MAX_CLIP_BYTES });
    writeTrimmed(raw, target);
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

function convertFolder(from, to, trimLead = false, ext = ".mp3") {
  let written = 0;
  for (const name of readdirSync(from).filter((file) => file.endsWith(ext)).sort()) {
    const target = path.join(to, `${name.slice(0, -ext.length)}.ulaw`);
    if (convert(path.join(from, name), target, trimLead)) {
      written += 1;
    }
  }
  return written;
}

if (process.argv.includes("--callback-unavailable")) {
  for (const lang of LINE_LANGS) {
    const out = path.join(LINES_OUT, lang);
    mkdirSync(out, { recursive: true });
    const wave = execFileSync("espeak-ng", ["-v", "hi+f3", "-s", "148", "--stdout", "--stdin"], {
      input: CALLBACK_UNAVAILABLE_TEXT[lang],
    });
    const raw = execFileSync("ffmpeg", [...QUIET, "-i", "-", "-af", FILTER, ...RAW, "-"], { input: wave });
    writeTrimmed(raw, path.join(out, `${CALLBACK_UNAVAILABLE_LINE}.ulaw`));
  }
  process.stdout.write(`wrote ${LINE_LANGS.length} callback fallback clips\n`);
  process.exit(0);
}

let written = 0;
for (const lang of LINE_LANGS) {
  const out = path.join(LINES_OUT, lang);
  written += convertFolder(path.join(SOURCE, lang), out, true);
  for (const name of readdirSync(out).filter((file) => file.endsWith(".ulaw")).sort()) {
    if (existsSync(path.join(SOURCE, lang, `${name.slice(0, -".ulaw".length)}.mp3`))) {
      continue;
    }
    const target = path.join(out, name);
    const raw = execFileSync("ffmpeg", [...QUIET, "-f", "mulaw", "-ar", String(TEL_RATE), "-ac", "1", "-i", target, ...RAW, "-"], { maxBuffer: MAX_CLIP_BYTES });
    if (writeTrimmed(raw, target)) {
      written += 1;
    }
  }
}
written += convertFolder(path.join(SOURCE, "samples"), SAMPLES_OUT);
// The signing check's lines are named by the hash of their words, and its sample answers lie beside them.
for (const lang of LINE_LANGS) {
  written += convertFolder(path.join(SIGNING, lang), path.join(LINES_OUT, "signing", lang), true, ".wav");
}
written += convertFolder(SIGNING, SAMPLES_OUT, false, ".wav");
process.stdout.write(`wrote ${written} phone clips\n`);
