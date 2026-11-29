import type { Lang } from "@/core/types";
import type { AsrProvider, AsrResult } from "@/providers/types";

/** Runs every recogniser on the same clip, in registry order; the first that answered at all is the primary reading. */
export async function hearAll(
  recognisers: readonly AsrProvider[],
  audio: Blob,
  opts: { lang: Lang },
): Promise<AsrResult[]> {
  const settled = await Promise.allSettled(recognisers.map((r) => r.transcribe(audio, opts)));
  const results: AsrResult[] = [];
  for (const outcome of settled) {
    if (outcome.status === "fulfilled") {
      results.push(outcome.value);
    }
  }
  return results;
}
