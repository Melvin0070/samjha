import { createHash } from "node:crypto";
import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { signingPromptClip } from "@/app/api/_lib/prompt-clip";
import { forbiddenSpeech } from "@/core/forbidden-speech";
import { SEED_LOAN } from "@/core/loan";
import { sampleId, whatIfSamples, type SampleKind } from "@/core/samples";
import { LINE_IDS } from "@/core/script";
import { signingLine } from "@/core/signing-lines";
import { FACT_ORDER, LANGS } from "@/core/types";
import { FIRST_WHATIF_WEEKS, understandingText, UNDERSTANDING_LINES } from "@/core/understanding";
import { FRAME_SAMPLES } from "./audio";
import { CALLBACK_UNAVAILABLE_LINE, CALLBACK_UNAVAILABLE_TEXT } from "./callback-unavailable";
import { lineClip, SIGNING_CLOSINGS, signingClip } from "./clips";

const LINES_DIR = join(process.cwd(), "public", "audio-tel");
const ANSWERS_DIR = join(process.cwd(), "evals", "fixtures", "tel");
const SAMPLE_KINDS: readonly SampleKind[] = ["correct", "wrong", "coached", "unsure"];
const CONSENT_RECORDINGS = {
  hi: {
    source: "f9f5e7f601b01e9bea621d39d6870064f6077fa02fff521bee423131b0968d4b",
    phone: "d4cf9ecc21ff59e7b5917f86e58bd0def350ad25d70ce8488347051faa5114d3",
  },
  bho: {
    source: "0012644258bdf229f7b09d7021d1a80e0272daaffaf3fffe0dda949cd2daa3ac",
    phone: "222f96b3c180a33a76264a0dee869e21cf6dde64143b9efb83dfe55effd53688",
  },
  mai: {
    source: "71496aeda9cc766ab4599b1cacc3e3cd7bb8f9fdb606cf1b474c2ffe968e0fcc",
    phone: "25a4ae03a0a083c7ca69cf8fbf002717df9d9aec5aa592af5eb2698ccc7f1f49",
  },
};

const sha256 = (audio: Uint8Array): string => createHash("sha256").update(audio).digest("hex");

function missingOrEmpty(path: string): boolean {
  return !existsSync(path) || statSync(path).size < FRAME_SAMPLES;
}

describe("phone-grade clips (R-TEL-3)", () => {
  it("R-TEL-3: every scripted line of the seed loan has an 8 kHz clip in each language", () => {
    const missing: string[] = [];
    for (const lang of LANGS) {
      for (const lineId of LINE_IDS) {
        const path = join(LINES_DIR, lang, `${lineId}.ulaw`);
        if (missingOrEmpty(path)) {
          missing.push(`${lang}/${lineId}`);
        }
      }
    }
    expect(missing).toEqual([]);
  });

  it("R-TEL-3: every sample answer has a phone-grade clip, so a call can be simulated with no keys", () => {
    const missing: string[] = [];
    for (const factId of FACT_ORDER) {
      for (const lang of LANGS) {
        for (const kind of SAMPLE_KINDS) {
          const id = sampleId(factId, lang, kind);
          if (missingOrEmpty(join(ANSWERS_DIR, `${id}.ulaw`))) {
            missing.push(id);
          }
        }
      }
    }
    expect(missing).toEqual([]);
  });

  it("R-TEL-22: every way the insurance question can end has a recording of its exact words, so no call waits on a live voice for its last line", () => {
    const missing: string[] = [];
    for (const lang of LANGS) {
      for (const line of [...SIGNING_CLOSINGS, "changed", "ready", "confirmChosen", "confirmRefused"] as const) {
        const clip = signingClip(lang, signingLine(lang, SEED_LOAN, line).text);
        if (!clip || clip.length < FRAME_SAMPLES) {
          missing.push(`${lang}/${line}`);
        }
      }
    }
    expect(missing).toEqual([]);
  });

  it.each(LANGS)("R-TEL-32: %s has exact recorded understanding prompts, follow-up cases and simulated answers", (lang) => {
    const revised = { ...SEED_LOAN, insurancePremium: 0, cashInHand: SEED_LOAN.principal - SEED_LOAN.fee };
    for (const line of UNDERSTANDING_LINES) {
      const cases = line === "whatIf" ? [FIRST_WHATIF_WEEKS, FIRST_WHATIF_WEEKS + 1, FIRST_WHATIF_WEEKS + 2] : [undefined];
      for (const weeks of cases) {
        const text = understandingText(lang, line === "costAfter" ? revised : SEED_LOAN, line, weeks);
        expect(forbiddenSpeech(text), `${line}/${weeks}`).toBeNull();
        expect(signingClip(lang, text)?.length, `${line}/${weeks}`).toBeGreaterThan(FRAME_SAMPLES);
      }
    }
    for (const sample of whatIfSamples(lang)) {
      expect(missingOrEmpty(join(ANSWERS_DIR, `${sample.id}.ulaw`)), sample.id).toBe(false);
    }
  });

  it.each(LANGS)("R-TEL-30: the branch contact instructions in %s have a keyless phone clip", (lang) => {
    expect(forbiddenSpeech(CALLBACK_UNAVAILABLE_TEXT[lang])).toBeNull();
    expect(lineClip(lang, CALLBACK_UNAVAILABLE_LINE)?.length).toBeGreaterThan(FRAME_SAMPLES);
  });

  it.each(LANGS)("R-TEL-31: the %s insurance question uses the phone copy of the approved recording", (lang) => {
    const { text } = signingLine(lang, SEED_LOAN, "consent");
    const source = readFileSync(join(process.cwd(), "public", signingPromptClip(lang, text)));
    const phone = signingClip(lang, text);
    // The text hash stays the same when the voice changes, so pin both recordings.
    expect({ source: sha256(source), phone: phone && sha256(phone) }).toEqual(CONSENT_RECORDINGS[lang]);
  });
});
