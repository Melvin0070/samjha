import { parseNumbers } from "@/core/numbers";
import { stripInvisible } from "@/lib/sanitize";
import type { CoachingDetector } from "./types";

// Imperative forms only. Sentences about herself (कहूँ, बोल देती हूँ, kahoon) and
// polite statements (कहोगे) are different tokens and never match.
const PROMPT_PHRASES: string[][] = [
  ["बोल", "दो"], ["बोल", "दे"], ["बोल", "दीजिए"], ["कह", "दो"], ["बता", "दो"],
  ["bol", "do"], ["bol", "de"], ["kah", "do"], ["bata", "do"],
  ["बोलो"], ["बोलिए"], ["बोलिये"], ["कहो"], ["कहिए"], ["कहिये"], ["बताओ"], ["दोहराओ"], ["बोल"],
  ["bolo"], ["boliye"], ["bolie"], ["kaho"], ["kahiye"], ["kahie"], ["batao"], ["dohrao"], ["dohraao"], ["bol"],
];
const BARE_ROOTS: ReadonlySet<string> = new Set(["बोल", "bol"]);
const FILLERS: ReadonlySet<string> = new Set(["ना", "न", "ज़रा", "na", "तो", "to", "जरा", "zara", "बस", "bas", "जल्दी", "jaldi"]);
const MAX_FILLERS = 2;
const TOKEN_SPLIT = /[^\p{L}\p{M}\p{N}]+/u;
const DIGIT_RUN = /[0-9०-९]+/gu;
const PROMPT_ONLY_FORMS: ReadonlySet<string> = new Set(PROMPT_PHRASES.flat());

function tokenize(transcript: string): string[] {
  return stripInvisible(transcript)
    .normalize("NFC")
    .toLowerCase()
    .split(TOKEN_SPLIT)
    .filter((t) => t !== "");
}

function isNumberToken(token: string | undefined): boolean {
  return token !== undefined && parseNumbers(token).length > 0;
}

function matchPhrase(tokens: string[], at: number): string[] | null {
  for (const phrase of PROMPT_PHRASES) {
    if (phrase.every((word, offset) => tokens[at + offset] === word)) {
      return phrase;
    }
  }
  return null;
}

function numberAfter(tokens: string[], from: number): boolean {
  let at = from;
  let fillers = 0;
  while (FILLERS.has(tokens[at]) && fillers < MAX_FILLERS) {
    at += 1;
    fillers += 1;
  }
  return isNumberToken(tokens[at]);
}

function promptAdjacentToNumber(tokens: string[]): string | null {
  for (let at = 0; at < tokens.length; at += 1) {
    const phrase = matchPhrase(tokens, at);
    if (!phrase) {
      continue;
    }
    const after = at + phrase.length;
    const bare = phrase.length === 1 && BARE_ROOTS.has(phrase[0]);
    // A trailing bare "bol" is too ambiguous ("870 bol diya"), so only
    // prompt-then-number counts for it.
    const numberBefore = !bare && isNumberToken(tokens[at - 1]);
    if (numberBefore || numberAfter(tokens, after)) {
      return phrase.join(" ");
    }
  }
  return null;
}

function repeatedAcrossPrompt(text: string): boolean {
  let prev: RegExpMatchArray | null = null;
  for (const run of text.matchAll(DIGIT_RUN)) {
    if (prev && prev[0] === run[0]) {
      const between = text.slice((prev.index ?? 0) + prev[0].length, run.index ?? 0);
      if (tokenize(between).some((t) => PROMPT_ONLY_FORMS.has(t))) {
        return true;
      }
    }
    prev = run;
  }
  return false;
}

export function heuristicEvidence(transcript: string): string | null {
  const tokens = tokenize(transcript);
  const phrase = promptAdjacentToNumber(tokens);
  if (phrase) {
    return `prompting word "${phrase}" next to a number`;
  }
  if (repeatedAcrossPrompt(stripInvisible(transcript))) {
    return "same number repeated with a prompt word between";
  }
  return null;
}

export const heuristicCoaching: CoachingDetector = {
  name: "rules",
  async detect(input) {
    return heuristicEvidence(input.transcript);
  },
};

// Sarvam batch diarization is not implemented: the batch API is a multi-step
// job (create, upload, start, poll, download) that cannot finish inside the 8 s
// call budget. The registry always uses the heuristic above.
export const sarvamDiarizationCoaching: CoachingDetector = {
  name: "sarvam",
  async detect() {
    return null;
  },
};
