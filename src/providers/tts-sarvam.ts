import { MODELS, SPEAKERS } from "@/lib/config";
import { fetchProvider } from "./http";
import type { TtsProvider } from "./types";

const URL_TTS = "https://api.sarvam.ai/text-to-speech";
export const TTS_MIME = "audio/mpeg";
export const TTS_EXT = "mp3";

/** Sarvam TTS has no Bhojpuri or Maithili voice; all three render as hi-IN. */
export async function synthesizeSarvam(
  apiKey: string,
  text: string,
  speaker: string,
  codec: "mp3" | "wav" = "mp3",
): Promise<ArrayBuffer> {
  const res = await fetchProvider(URL_TTS, {
    method: "POST",
    headers: { "api-subscription-key": apiKey, "Content-Type": "application/json" },
    body: JSON.stringify({
      text,
      target_language_code: "hi-IN",
      language_code: "hi-IN",
      model: MODELS.sarvamTts,
      speaker,
      output_audio_codec: codec,
    }),
  });
  const data = (await res.json()) as { audios?: string[] };
  const joined = (data.audios ?? []).join("");
  if (joined === "") {
    throw new Error("tts returned no audio");
  }
  const bytes = Buffer.from(joined, "base64");
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

export function sarvamTts(apiKey: string): TtsProvider {
  return {
    name: "sarvam",
    async speak(text) {
      return { audio: await synthesizeSarvam(apiKey, text, SPEAKERS.samjha), mime: TTS_MIME };
    },
  };
}
