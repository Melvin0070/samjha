import { existsSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { sampleId, type SampleKind } from "@/core/samples";
import { LINE_IDS } from "@/core/script";
import { FACT_ORDER, LANGS } from "@/core/types";
import { FRAME_SAMPLES } from "./audio";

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
});
