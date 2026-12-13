import { existsSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { SEED_LOAN } from "@/core/loan";
import { sampleId, type SampleKind } from "@/core/samples";
import { LINE_IDS } from "@/core/script";
import { signingLine } from "@/core/signing-lines";
import { FACT_ORDER, LANGS } from "@/core/types";
import { FRAME_SAMPLES } from "./audio";
import { SIGNING_CLOSINGS, signingClip } from "./clips";

const LINES_DIR = join(process.cwd(), "public", "audio-tel");
const ANSWERS_DIR = join(process.cwd(), "evals", "fixtures", "tel");
const SAMPLE_KINDS: readonly SampleKind[] = ["correct", "wrong", "coached", "unsure"];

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
      for (const line of [...SIGNING_CLOSINGS, "changed", "ready"] as const) {
        const clip = signingClip(lang, signingLine(lang, SEED_LOAN, line).text);
        if (!clip || clip.length < FRAME_SAMPLES) {
          missing.push(`${lang}/${line}`);
        }
      }
    }
    expect(missing).toEqual([]);
  });
});
