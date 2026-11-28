import { MODELS } from "@/lib/config";
import { audioFilename } from "./asr-sarvam";
import { fetchProvider } from "./http";
import type { AsrProvider, AsrResult } from "./types";

const URL_TRANSCRIBE = "https://api.openai.com/v1/audio/transcriptions";

export function openaiAsr(apiKey: string): AsrProvider {
  return {
    name: "openai",
    async transcribe(audio, opts): Promise<AsrResult> {
      const form = new FormData();
      form.append("file", audio, audioFilename(audio));
      form.append("model", MODELS.openaiAsr);
      // languages[] takes ISO 639-1; Bhojpuri and Maithili are decoded as Hindi.
      form.append("languages[]", "hi");
      for (const term of opts.keyterms) {
        form.append("keywords[]", term);
      }
      const res = await fetchProvider(URL_TRANSCRIBE, {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}` },
        body: form,
      });
      const data = (await res.json()) as { text?: string };
      return { text: (data.text ?? "").trim(), textEn: "", provider: "openai", durationSec: null };
    },
  };
}
