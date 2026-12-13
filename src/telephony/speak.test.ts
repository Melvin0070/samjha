import { describe, expect, it } from "vitest";
import type { Lang } from "@/core/types";
import type { TtsProvider } from "@/providers/types";
import { wavOf } from "./audio";
import { speak, type SpeakDeps } from "./speak";

const CLIP = new Uint8Array([1, 2, 3]);
const CANNED = new Uint8Array([9, 9]);
const TONE_SAMPLES = 1600;
const TTS_RATE = 16000;

function deps(tts: TtsProvider | null, clips: Record<string, Uint8Array> = {}): SpeakDeps & { spoken: string[] } {
  const spoken: string[] = [];
  return {
    spoken,
    clip: async (_lang: Lang, lineId: string) => clips[lineId] ?? null,
    tts: tts && {
      name: tts.name,
      speak: async (text, opts) => {
        spoken.push(text);
        return tts.speak(text, opts);
      },
    },
  };
}

const wavTts: TtsProvider = {
  name: "sarvam",
  speak: async () => ({ audio: wavOf(new Int16Array(TONE_SAMPLES).fill(1000), TTS_RATE).buffer, mime: "audio/wav" }),
};

describe("speak (R-TEL-8)", () => {
  it("R-TEL-8: a script line plays its recorded clip and never calls the speech provider", async () => {
    const d = deps(wavTts, { "ask.total": CLIP });
    const out = await speak({ lineId: "ask.total", text: "anything" }, "hi", d);
    expect(out).toEqual({ audio: CLIP, source: "clip" });
    expect(d.spoken).toEqual([]);
  });

  it("R-TEL-8: composed text that passes the guard is spoken and brought to 8 kHz", async () => {
    const d = deps(wavTts);
    const out = await speak({ text: "आपने कहा 870, सही है?" }, "hi", d);
    expect(out?.source).toBe("tts");
    expect(out?.audio.length).toBe(TONE_SAMPLES / 2);
    expect(d.spoken).toHaveLength(1);
  });

  it("R-TEL-8: composed text the guard refuses is never spoken; the canned clip plays", async () => {
    const d = deps(wavTts, { say_again: CANNED });
    const out = await speak(
      { text: "आपने कहा 900, सही है?", lines: [{ text: "आपने कहा 870, सही है?", freedom: "verbatim" }] },
      "hi",
      d,
    );
    expect(out?.source).toBe("canned");
    expect(out?.audio).toBe(CANNED);
    expect(d.spoken).toEqual([]);
  });

  it("R-TEL-8: with no key, or audio that is not WAV, the canned clip plays", async () => {
    const mp3: TtsProvider = { name: "sarvam", speak: async () => ({ audio: new ArrayBuffer(8), mime: "audio/mpeg" }) };
    expect((await speak({ text: "सही है?" }, "hi", deps(null, { say_again: CANNED })))?.fault).toBe("key not set");
    expect((await speak({ text: "सही है?" }, "hi", deps(mp3, { say_again: CANNED })))?.source).toBe("canned");
    expect(await speak({ text: "सही है?" }, "hi", deps(null))).toBeNull();
  });
});
