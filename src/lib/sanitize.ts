// Zero-width, bidi-control and C0/C1 control characters; used to defeat
// look-alike evasion in the coaching heuristic and delimiter tricks in prompts.
const INVISIBLE = /[\u0000-\u001F\u007F-\u009F­​-‏‪-‮⁠-⁤﻿]/gu;
const DEVANAGARI_LETTER = /[ऀ-ॿ]/u;
const ANY_LETTER = /\p{L}/u;
const DEVANAGARI_SHARE = 0.6;

export const MAX_PROMPT_TRANSCRIPT = 500;
export const MAX_GLOSS = 300;

export function stripInvisible(text: string): string {
  return text.replace(INVISIBLE, "");
}

/** For text placed between <transcript> delimiters: the model cannot be broken out of them. */
export function sanitizeForPrompt(text: string, max = MAX_PROMPT_TRANSCRIPT): string {
  return stripInvisible(text).slice(0, max).replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

/** Plain-text clean-up for model output that is stored in the ledger. */
export function sanitizeGloss(text: string): string {
  return stripInvisible(text).replaceAll("<", "").replaceAll(">", "").trim().slice(0, MAX_GLOSS);
}

export function isDevanagariDominant(text: string): boolean {
  let letters = 0;
  let devanagari = 0;
  for (const ch of text) {
    if (DEVANAGARI_LETTER.test(ch)) {
      devanagari += 1;
      letters += 1;
    } else if (ANY_LETTER.test(ch)) {
      letters += 1;
    }
  }
  return letters > 0 && devanagari / letters >= DEVANAGARI_SHARE;
}
