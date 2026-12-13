import { copyFileSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { findSample } from "@/core/samples";
import type { AsrProvider } from "@/providers/types";
import { parseClipName, report, scoreClips } from "./real-voices";

const SAMPLES = join(__dirname, "..", "public", "audio", "samples");

/** Hears each sample clip as its own script, so the test needs no key. Two of them, as the app runs with both keys. */
function scriptAsr(): AsrProvider {
  return {
    name: "sarvam",
    async transcribe(audio) {
      const bytes = Buffer.from(await audio.arrayBuffer());
      for (const id of ["cash_in_hand.hi.correct", "cash_in_hand.hi.wrong"]) {
        const clip = readFileSync(join(SAMPLES, `${id}.mp3`));
        if (clip.equals(bytes)) return { text: findSample(id)?.text ?? "", textEn: "", provider: "sarvam", durationSec: null };
      }
      return { text: "", textEn: "", provider: "sarvam", durationSec: null };
    },
  };
}

describe("real-voice harness", () => {
  it("R-GUARD-2: reads fact, language and labelled verdict from the clip name", () => {
    expect(parseClipName("instalment.hi.pass.speaker1.webm")).toEqual({ factId: "instalment", lang: "hi", expect: "pass" });
    expect(parseClipName("instalment.xx.pass.a.webm")).toBeNull();
    expect(parseClipName("notes.txt")).toBeNull();
  });

  it("R-GUARD-2: scores clips through the app's judge and reports counts, never words or names", async () => {
    const dir = mkdtempSync(join(tmpdir(), "real-voices-"));
    copyFileSync(join(SAMPLES, "cash_in_hand.hi.correct.mp3"), join(dir, "cash_in_hand.hi.pass.a.mp3"));
    copyFileSync(join(SAMPLES, "cash_in_hand.hi.wrong.mp3"), join(dir, "cash_in_hand.hi.fail.b.mp3"));
    writeFileSync(join(dir, "badly-named.mp3"), "x");
    const tally = await scoreClips(dir, [scriptAsr(), scriptAsr()]);
    expect(tally).toMatchObject({ clips: 2, right: 2, skipped: 1, wrongPasses: 0, missedPasses: 0 });
    const md = report(tally, ["script"]);
    expect(md).toContain("| same verdict as labelled | 2 | 100.0% |");
    expect(md).not.toContain(".mp3");
    expect(md).not.toContain(findSample("cash_in_hand.hi.correct")?.text ?? "unreachable");
  });
});
