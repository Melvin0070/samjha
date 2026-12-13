// Reproducible offline demo assets; no provider, account or secrets. Requires eSpeak NG on PATH.
// With --sarvam the same clips are spoken by Samjha's Sarvam voice instead (paid; the stage build):
// envkit run -- npx tsx scripts/render-signing-demo.ts --sarvam
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { signingPromptClip } from "@/app/api/_lib/prompt-clip";
import { answerFor, FIXED_TS } from "@/core/fixtures";
import { SEED_LOAN } from "@/core/loan";
import { sampleAnswers } from "@/core/samples";
import { createSession, reviseSigningLoan, sayItemText, step } from "@/core/session";
import { signingSample } from "@/core/signing-samples";
import { FACT_ORDER, LANGS, type AnswerEvent, type SessionState, type StepResult } from "@/core/types";
import { SPEAKERS } from "@/lib/config";
import { synthesizeSarvam } from "@/providers/tts-sarvam";

const VOICE = "hi";
const ASSISTANT_RATE = "171";
const BORROWER_RATE = "159";
const outputs = new Map<string, { text: string; speaker: "assistant" | "sample" }>();

function addPrompts(result: StepResult, includeFixed = false): void {
  for (const item of result.say) {
    if (item.kind === "fixed" && !includeFixed) continue;
    const text = sayItemText(item, result.state);
    outputs.set(signingPromptClip(result.state.lang, text), { text, speaker: "assistant" });
  }
}

function answer(state: SessionState, text: string): AnswerEvent {
  return { ...answerFor(state, text), channel: "sample" };
}

for (const lang of LANGS) {
  const intro = createSession(SEED_LOAN, lang, "synthetic-refusal", FIXED_TS, "signing");
  addPrompts(intro);
  let state = intro.state;
  for (const fact of FACT_ORDER) {
    const sample = sampleAnswers(fact, lang).find((entry) => entry.kind === "correct");
    if (!sample) throw new Error(`Missing demo sample: ${lang}/${fact}`);
    const next = step(state, answer(state, sample.text));
    addPrompts(next);
    state = next.state;
  }
  for (const phase of ["consent", "recheck"] as const) {
    const sample = signingSample(lang, phase);
    outputs.set(sample.audioUrl, { text: sample.text, speaker: "sample" });
  }
  const refused = step(state, answer(state, signingSample(lang, "consent").text));
  addPrompts(refused);
  const revision = reviseSigningLoan(refused.state, FIXED_TS);
  if (!revision) throw new Error(`No refusal revision for ${lang}`);
  addPrompts(revision, true);
  const done = step(revision.state, answer(revision.state, signingSample(lang, "recheck").text));
  if (done.state.status !== "passed") throw new Error(`Recheck did not pass for ${lang}`);
  addPrompts(done, true);
}

const sarvamKey = process.argv.includes("--sarvam") ? process.env.SARVAM_API_KEY?.trim() : undefined;
if (process.argv.includes("--sarvam") && !sarvamKey) throw new Error("SARVAM_API_KEY is not set");

async function main(): Promise<void> {
  for (const [url, { text, speaker }] of outputs) {
    const path = join(process.cwd(), "public", url);
    mkdirSync(dirname(path), { recursive: true });
    if (sarvamKey) {
      const voice = speaker === "assistant" ? SPEAKERS.samjha : SPEAKERS.sampleWoman;
      writeFileSync(path, Buffer.from(await synthesizeSarvam(sarvamKey, text, voice, "wav")));
      continue;
    }
    const variant = speaker === "assistant" ? VOICE : `${VOICE}+f3`;
    execFileSync("espeak-ng", ["-v", variant, "-s", speaker === "assistant" ? ASSISTANT_RATE : BORROWER_RATE, "-w", path, "--stdin"], { input: text });
  }
  process.stdout.write(`Rendered ${outputs.size} ${sarvamKey ? "Sarvam" : "offline synthetic"} signing clips.\n`);
}

main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
