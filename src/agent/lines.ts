import type { Prompt } from "@/lib/api-types";

export function captionOf(prompts: readonly Prompt[]): string | null {
  return prompts.at(-1)?.text ?? null;
}
