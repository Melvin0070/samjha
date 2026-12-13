import { createHash } from "node:crypto";
import type { Lang } from "@/core/types";

/** A versioned asset addresses its exact language and wording, not a mutable loan ID. */
export function signingPromptClip(lang: Lang, text: string): string {
  const digest = createHash("sha256").update(text).digest("hex");
  return `/audio/signing/${lang}/${digest}.wav`;
}
