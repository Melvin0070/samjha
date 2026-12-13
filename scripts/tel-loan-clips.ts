// Records the gold and bank loans' lines (terms, re-explanations, understanding and signing) straight to phone clips, in Samjha's Sarvam
// voice, so a call on those loans speaks recorded words rather than the live voice (R-TEL-35).
// Writes public/audio-tel/signing/{lang}/{hash of the words}.ulaw, the same place and name the
// call looks up. The app's own WAVs are not written here; they belong to the Check lane.
// Paid: run only when asked. Usage: envkit run -- npx tsx scripts/tel-loan-clips.ts [--force]
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { checkFacts, inCadence, isClauseFact } from "@/core/check-facts";
import { LOANS, SEED_LOAN } from "@/core/loan";
import { cannedReexplain, LINE_IDS, lineTextFor } from "@/core/script";
import { signingLine } from "@/core/signing-lines";
import { LANGS, type Lang, type Loan } from "@/core/types";
import { understandingText, UNDERSTANDING_LINES } from "@/core/understanding";
import { SPEAKERS } from "@/lib/config";
import { synthesizeSarvam } from "@/providers/tts-sarvam";
import { trimLeadingSilence } from "@/telephony/trim";

const TEL_RATE = 8000;
const MAX_CLIP_BYTES = 64 * 1024 * 1024;
const QUIET = ["-hide_banner", "-loglevel", "error"];
const RAW = ["-f", "s16le", "-ar", String(TEL_RATE), "-ac", "1"];
// Same band as scripts/telephony-audio.mjs: a phone carries about 300 to 3400 Hz.
const FILTER = "highpass=f=100,lowpass=f=3500";
const OUT = path.join(process.cwd(), "public", "audio-tel", "signing");
const WHATIF_CASES = [2, 3, 4];
const ATTEMPTS = [1, 2];
const SIGNING_KEYS = ["consent", "confirmChosen", "confirmRefused", "chosen", "changed", "declined", "review", "cash", "uncovered", "ready"] as const;

/** Every line a call on this loan can say whose words differ from the seed loan's: the same set as scripts/render-loan-audio.ts. */
function textsFor(loan: Loan, lang: Lang): string[] {
  const texts: string[] = [];
  const revised = { ...loan, id: `${loan.id}-r1`, insurancePremium: 0, cashInHand: loan.principal - loan.fee };
  const facts = checkFacts(loan);
  for (const id of [...LINE_IDS, ...facts.flatMap((f) => [`explain.${f}`, `ask.${f}`])]) {
    const text = lineTextFor(lang, id, loan);
    // A clause line is never a seed line; any other line with the seed's words plays the seed clip.
    const fact = id.slice(id.indexOf(".") + 1);
    if (isClauseFact(fact as never) || text !== lineTextFor(lang, id, SEED_LOAN)) texts.push(text);
  }
  for (const f of facts) for (const a of ATTEMPTS) texts.push(cannedReexplain(f, lang, a, [], loan));
  for (const line of UNDERSTANDING_LINES) {
    const cases = line === "whatIf" ? WHATIF_CASES : [undefined];
    for (const n of cases) texts.push(inCadence(understandingText(lang, line === "costAfter" ? revised : loan, line, n), loan));
  }
  for (const key of SIGNING_KEYS) texts.push(signingLine(lang, key === "cash" ? revised : loan, key).text);
  return texts;
}

function toPhone(wav: Buffer, target: string): void {
  const raw = execFileSync("ffmpeg", [...QUIET, "-i", "-", "-af", FILTER, ...RAW, "-"], { input: wav, maxBuffer: MAX_CLIP_BYTES });
  const pcm = new Int16Array(Uint8Array.from(raw).buffer);
  const kept = trimLeadingSilence(pcm, TEL_RATE);
  execFileSync("ffmpeg", [...QUIET, "-y", ...RAW, "-i", "-", "-f", "mulaw", target], {
    input: Buffer.from(kept.buffer, kept.byteOffset, kept.byteLength),
  });
}

async function main(): Promise<void> {
  const apiKey = process.env.SARVAM_API_KEY?.trim();
  if (!apiKey) throw new Error("SARVAM_API_KEY is not set");
  const force = process.argv.includes("--force");
  const jobs = new Map<string, string>();
  for (const loan of Object.values(LOANS)) {
    if (loan.id === SEED_LOAN.id || !loan.clauses) continue;
    for (const lang of LANGS) {
      for (const text of textsFor(loan, lang)) {
        const digest = createHash("sha256").update(text).digest("hex");
        jobs.set(path.join(OUT, lang, `${digest}.ulaw`), text);
      }
    }
  }
  let rendered = 0;
  for (const [target, text] of jobs) {
    if (!force && existsSync(target)) continue;
    mkdirSync(path.dirname(target), { recursive: true });
    toPhone(Buffer.from(await synthesizeSarvam(apiKey, text, SPEAKERS.samjha, "wav")), target);
    rendered += 1;
  }
  process.stdout.write(`Rendered ${rendered} of ${jobs.size} loan phone clips.\n`);
}

main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
