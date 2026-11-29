import type { Lang } from "@/core/types";
import { MODELS } from "@/lib/config";
import { fetchProvider } from "./http";
import type { AsrProvider, AsrResult } from "./types";

const URL_STT = "https://api.sarvam.ai/speech-to-text";

// Sarvam has no Bhojpuri; it is recognised as Hindi.
const LANGUAGE_CODE: Record<Lang, string> = { hi: "hi-IN", bho: "hi-IN", mai: "mai-IN" };

const MIME_EXT: Record<string, string> = {
  "audio/webm": "webm",
  "audio/ogg": "ogg",
  "audio/wav": "wav",
  "audio/x-wav": "wav",
  "audio/mp4": "mp4",
  "audio/mpeg": "mp3",
};

export function audioFilename(blob: Blob): string {
  const base = blob.type.split(";")[0].trim();
  return `answer.${MIME_EXT[base] ?? "webm"}`;
}

interface SarvamSttResponse {
  transcript?: string;
  timestamps?: { start_time_seconds?: number[]; end_time_seconds?: number[] } | null;
}

export function sarvamAsr(apiKey: string): AsrProvider {
  return {
    name: "sarvam",
    async transcribe(audio, opts): Promise<AsrResult> {
      const form = new FormData();
      form.append("file", audio, audioFilename(audio));
      form.append("model", MODELS.sarvamAsr);
      // Verbatim keeps number words for our parser. Sarvam's digit formatting misreads
      // Maithili figures ("छह सय" became 38006, "आठ सय सत्तर" became 8:70).
      form.append("mode", "verbatim");
      form.append("language_code", LANGUAGE_CODE[opts.lang]);
      form.append("with_timestamps", "true");
      const res = await fetchProvider(URL_STT, {
        method: "POST",
        headers: { "api-subscription-key": apiKey },
        body: form,
      });
      const data = (await res.json()) as SarvamSttResponse;
      const ends = data.timestamps?.end_time_seconds ?? [];
      const starts = data.timestamps?.start_time_seconds ?? [];
      const speechStart = starts.length > 0 ? Math.min(...starts) : 0;
      return {
        text: (data.transcript ?? "").trim(),
        textEn: "",
        provider: "sarvam",
        durationSec: ends.length > 0 ? Math.max(...ends) - speechStart : null,
      };
    },
  };
}
