// Renders every line the check speaks for the loans that are not the seed loan (finale
// items 3 and 8), in Samjha's Sarvam voice, under the signing clip path that a signing
// session plays by the hash of its words. Paid: run only when asked.
// Usage: envkit run -- npx tsx scripts/render-loan-audio.ts [--force]
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { signingPromptClip } from "@/app/api/_lib/prompt-clip";
import { checkFacts, inCadence } from "@/core/check-facts";
import { LOANS, SEED_LOAN } from "@/core/loan";
import { cannedReexplain, LINE_IDS, lineTextFor } from "@/core/script";
import { signingLine } from "@/core/signing-lines";
import { LANGS, type Loan } from "@/core/types";
import { understandingText, UNDERSTANDING_LINES } from "@/core/understanding";
import { SPEAKERS } from "@/lib/config";
import { synthesizeSarvam } from "@/providers/tts-sarvam";

const WHATIF_CASES = [2, 3, 4];
const ATTEMPTS = [1, 2];
const SIGNING_KEYS = ["consent", "confirmChosen", "confirmRefused", "chosen", "changed", "declined", "review", "cash", "uncovered", "ready"] as const;
const PUBLIC = path.join(process.cwd(), "public");

function textsFor(loan: Loan, lang: (typeof LANGS)[number]): Set<string> {
  const texts = new Set<string>();
  const revised = { ...loan, id: `${loan.id}-r1`, insurancePremium: 0, cashInHand: loan.principal - loan.fee };
  const facts = checkFacts(loan);
  for (const id of [...LINE_IDS, ...facts.flatMap((f) => [`explain.${f}`, `ask.${f}`])]) texts.add(lineTextFor(lang, id, loan));
  for (const f of facts) for (const a of ATTEMPTS) texts.add(cannedReexplain(f, lang, a, [], loan));
  for (const line of UNDERSTANDING_LINES) {
    const cases = line === "whatIf" ? WHATIF_CASES : [undefined];
    for (const n of cases) texts.add(inCadence(understandingText(lang, line === "costAfter" ? revised : loan, line, n), loan));
  }
  for (const key of SIGNING_KEYS) texts.add(signingLine(lang, key === "cash" ? revised : loan, key).text);
  return texts;
}

async function main(): Promise<void> {
  const apiKey = process.env.SARVAM_API_KEY?.trim();
  if (!apiKey) throw new Error("SARVAM_API_KEY is not set");
  const force = process.argv.includes("--force");
  const jobs: { file: string; text: string }[] = [];
  for (const loan of Object.values(LOANS)) {
    if (loan.id === SEED_LOAN.id || !loan.clauses) continue;
    for (const lang of LANGS) {
      for (const text of textsFor(loan, lang)) jobs.push({ file: path.join(PUBLIC, signingPromptClip(lang, text)), text });
    }
  }
  const unique = [...new Map(jobs.map((j) => [j.file, j])).values()];
  let rendered = 0;
  for (const job of unique) {
    if (!force && existsSync(job.file)) continue;
    await mkdir(path.dirname(job.file), { recursive: true });
    await writeFile(job.file, Buffer.from(await synthesizeSarvam(apiKey, job.text, SPEAKERS.samjha, "wav")));
    rendered += 1;
  }
  process.stdout.write(`Rendered ${rendered} of ${unique.length} loan clips.\n`);
}

main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
