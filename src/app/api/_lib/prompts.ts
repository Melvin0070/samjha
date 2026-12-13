import { sayItemText } from "@/core/session";
import { isSeedTerms } from "@/core/signing-demo";
import type { Lang, SayItem, SessionState } from "@/core/types";
import type { Prompt } from "@/lib/api-types";
import { promptAudioTicket } from "./prompt-audio-ticket";
import { signingPromptClip } from "./prompt-clip";
import { publicUrlIfExists } from "./public-files";

export function issuedPrompt(text: string, lang: Lang, audioUrl: string | null, freedom: Prompt["freedom"] = "verbatim"): Prompt {
  return { text, lang, audioUrl, freedom, ...(audioUrl === null && { audioTicket: promptAudioTicket(text, lang) }) };
}

export function resolvePrompts(items: SayItem[], state: SessionState): Promise<Prompt[]> {
  const { lang, loan } = state;
  const seedTerms = isSeedTerms(loan);
  const prompts = items.map((item) => {
    const text = sayItemText(item, state);
    const recording = item.kind === "fixed" && seedTerms ? publicUrlIfExists(`/audio/${lang}/${item.lineId}.mp3`) : null;
    const signingRecording = state.signing ? publicUrlIfExists(signingPromptClip(lang, text)) : null;
    const freedom = item.kind === "reexplain" && !state.signing ? "rephrase" : "verbatim";
    return issuedPrompt(text, lang, recording ?? signingRecording, freedom);
  });
  return Promise.resolve(prompts);
}
