import audioIndex from "@/lib/audio-index.json";

const AVAILABLE: ReadonlySet<string> = new Set(audioIndex);

/** Pre-rendered files are listed at build time by scripts/index-audio.mjs. */
export function publicUrlIfExists(urlPath: string): string | null {
  return AVAILABLE.has(urlPath) ? urlPath : null;
}
