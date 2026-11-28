import type { Lang } from "@/core/types";
import { voiceRules } from "@/core/voice-rules";
import type { Prompt } from "@/lib/api-types";

const TAG: Record<Prompt["freedom"], string> = { verbatim: "VERBATIM", rephrase: "REPHRASE" };

/**
 * Per-turn instructions for the voice model: the standing rules, then the
 * server's lines in order. The rules are repeated because instructions on a
 * response replace the session's for that response.
 */
export function linesToInstructions(prompts: readonly Prompt[], lang: Lang): string {
  const lines = prompts.map((p, i) => `${i + 1}. [${TAG[p.freedom]}] ${p.text}`);
  return [voiceRules(lang), "", "Say these lines now, in this order, then stop and wait:", ...lines].join("\n");
}

export function captionOf(prompts: readonly Prompt[]): string | null {
  return prompts.at(-1)?.text ?? null;
}
