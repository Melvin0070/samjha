// Speech for the lines that have no clip: a second explanation, a read-back, an
// answer from the record. The text is the server's own and has already passed
// the forbidden-speech check in `Call`. Any failure returns null and the call
// falls back to a recorded line, so a slow or missing voice never stalls a call.

import { createHash } from "node:crypto";
import type { Lang } from "@/core/types";
import { pcmOfBytes, toLine } from "./audio";

const ENDPOINT = "https://api.openai.com/v1/audio/speech";
/** OpenAI's raw PCM is 24 kHz, 16-bit, mono. */
const PCM_RATE = 24_000;
/** She is waiting on the line: past this the recorded line is used instead. */
const SPEAK_BUDGET_MS = 4000;
const MAX_CACHED = 200;
const MAX_CHARS = 600;

export interface SpeakOptions {
  apiKey: string;
  model: string;
  voice: string;
  fetchImpl?: typeof fetch;
}

/** Returns a function that turns server text into 8 kHz μ-law, or null when it cannot. */
export function openAiSpeak(options: SpeakOptions): (text: string, lang: Lang) => Promise<Uint8Array | null> {
  const cache = new Map<string, Uint8Array>();
  const send = options.fetchImpl ?? fetch;
  return async (text, lang) => {
    if (text.length > MAX_CHARS) {
      return null;
    }
    const key = createHash("sha256").update(`${lang}\n${text}`).digest("hex");
    const cached = cache.get(key);
    if (cached) {
      return cached;
    }
    try {
      const response = await send(ENDPOINT, {
        method: "POST",
        headers: { Authorization: `Bearer ${options.apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({ model: options.model, voice: options.voice, input: text, response_format: "pcm" }),
        signal: AbortSignal.timeout(SPEAK_BUDGET_MS),
      });
      if (!response.ok) {
        return null;
      }
      const pcm = pcmOfBytes(new Uint8Array(await response.arrayBuffer()));
      if (pcm.length === 0) {
        return null;
      }
      const line = toLine({ pcm, rate: PCM_RATE });
      if (cache.size >= MAX_CACHED) {
        cache.clear();
      }
      cache.set(key, line);
      return line;
    } catch {
      return null;
    }
  };
}
