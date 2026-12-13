// The committed phone clips, read once from disk. Server only.

import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Lang } from "@/core/types";

const LINE_ID = /^[a-z0-9_.]+$/;
const SAMPLE_ID = /^[a-z0-9_.-]+$/;
const cache = new Map<string, Uint8Array | null>();

/** The signing check's last words that the offline render never reaches; `npm run tel:closings` records them. */
export const SIGNING_CLOSINGS = ["chosen", "declined", "review"] as const;

/** The 8 kHz μ-law clip of a script line of the seed loan, or null when there is none. */
export function lineClip(lang: Lang, lineId: string, root: string = process.cwd()): Uint8Array | null {
  if (!LINE_ID.test(lineId)) {
    return null;
  }
  const path = join(root, "public", "audio-tel", lang, `${lineId}.ulaw`);
  if (!cache.has(path)) {
    cache.set(path, existsSync(path) ? new Uint8Array(readFileSync(path)) : null);
  }
  return cache.get(path) ?? null;
}

/** The phone clip of a signing line, found by the hash of its exact words; null when those words were never recorded. */
export function signingClip(lang: Lang, text: string, root: string = process.cwd()): Uint8Array | null {
  const digest = createHash("sha256").update(text).digest("hex");
  const path = join(root, "public", "audio-tel", "signing", lang, `${digest}.ulaw`);
  if (!cache.has(path)) {
    cache.set(path, existsSync(path) ? new Uint8Array(readFileSync(path)) : null);
  }
  return cache.get(path) ?? null;
}

/** A sample answer as it sounds on a phone line; used only by the simulated call. */
export function answerClip(sampleId: string, root: string = process.cwd()): Uint8Array | null {
  if (!SAMPLE_ID.test(sampleId)) {
    return null;
  }
  const path = join(root, "evals", "fixtures", "tel", `${sampleId}.ulaw`);
  return existsSync(path) ? new Uint8Array(readFileSync(path)) : null;
}
