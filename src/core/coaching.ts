// Transcript-only coaching cue (R-FAIL-4). Mirrors the provider heuristic's rule
// so keyless grading and the API agree: only an imperative prompt form next to a
// number, or a number/phrase repeated across a prompt, counts. First-person and
// polite statements ("कहूँ", "आप बोलिए सही है", "sach bol deti hoon") never match.
import { parseNumbers } from "./numbers";

const PROMPT_PHRASES: readonly (readonly string[])[] = [
  ["बोल", "दो"], ["बोल", "दे"], ["बोल", "दीजिए"], ["कह", "दो"], ["बता", "दो"],
  ["bol", "do"], ["bol", "de"], ["kah", "do"], ["bata", "do"],
  ["बोलो"], ["बोलिए"], ["बोलिये"], ["कहो"], ["कहिए"], ["कहिये"], ["बताओ"], ["दोहराओ"], ["बोल"],
  ["bolo"], ["boliye"], ["bolie"], ["kaho"], ["kahiye"], ["kahie"], ["batao"], ["dohrao"], ["dohraao"], ["bol"],
];
const BARE_ROOTS: ReadonlySet<string> = new Set(["बोल", "bol"]);
const FILLERS: ReadonlySet<string> = new Set(["ना", "न", "na", "तो", "to", "जरा", "ज़रा", "zara", "बस", "bas", "जल्दी", "jaldi"]);
const PROMPT_ONLY_FORMS: ReadonlySet<string> = new Set(PROMPT_PHRASES.flat());
const SINGLE_WORD_PROMPTS: ReadonlySet<string> = new Set(
  PROMPT_PHRASES.filter((p) => p.length === 1 && !BARE_ROOTS.has(p[0] ?? "")).map((p) => p[0] ?? ""),
);
const MAX_FILLERS = 2;
const REPEAT_PHRASE_LEN = 2;

const INVISIBLE_RE = /[­​-‏⁠-⁤﻿]/g;
const TOKEN_SPLIT_RE = /[^\p{L}\p{M}\p{N}]+/u;

function tokens(transcript: string): string[] {
  return transcript
    .replace(INVISIBLE_RE, "")
    .normalize("NFC")
    .toLowerCase()
    .split(TOKEN_SPLIT_RE)
    .filter((t) => t !== "");
}

function isNumberToken(token: string | undefined): boolean {
  return token !== undefined && parseNumbers(token).length > 0;
}

function phraseAt(toks: string[], at: number): readonly string[] | null {
  for (const phrase of PROMPT_PHRASES) {
    if (phrase.every((word, offset) => toks[at + offset] === word)) {
      return phrase;
    }
  }
  return null;
}

function numberAfter(toks: string[], from: number): boolean {
  let at = from;
  let fillers = 0;
  while (fillers < MAX_FILLERS && FILLERS.has(toks[at] ?? "")) {
    at += 1;
    fillers += 1;
  }
  return isNumberToken(toks[at]);
}

function promptNextToNumber(toks: string[]): string | null {
  for (let at = 0; at < toks.length; at++) {
    const phrase = phraseAt(toks, at);
    if (!phrase) {
      continue;
    }
    const bare = phrase.length === 1 && BARE_ROOTS.has(phrase[0] ?? "");
    // A trailing bare "bol" is too ambiguous ("870 bol diya"); only prompt-then-number counts.
    const numberBefore = !bare && isNumberToken(toks[at - 1]);
    if (numberBefore || numberAfter(toks, at + phrase.length)) {
      return phrase.join(" ");
    }
  }
  return null;
}

/** "बोलो मरने पर लोन माफ… मरने पर लोन माफ": a prompt, then the same words said twice. */
function promptThenRepeat(toks: string[]): boolean {
  const promptAt = toks.findIndex((t) => SINGLE_WORD_PROMPTS.has(t));
  if (promptAt < 0) {
    return false;
  }
  const rest = toks.slice(promptAt + 1);
  const seen = new Set<string>();
  for (let i = 0; i + REPEAT_PHRASE_LEN <= rest.length; i++) {
    const gram = rest.slice(i, i + REPEAT_PHRASE_LEN).join(" ");
    if (seen.has(gram) && i >= REPEAT_PHRASE_LEN) {
      return true;
    }
    seen.add(gram);
  }
  return false;
}

/** "870 बोलो 870": the same number on both sides of a prompt word. */
function numberRepeatedAcrossPrompt(toks: string[]): boolean {
  for (const [at, t] of toks.entries()) {
    if (!PROMPT_ONLY_FORMS.has(t)) {
      continue;
    }
    const before = new Set(parseNumbers(toks.slice(0, at).join(" ")));
    if (parseNumbers(toks.slice(at + 1).join(" ")).some((n) => before.has(n))) {
      return true;
    }
  }
  return false;
}

/** Evidence string when the transcript itself shows a second voice prompting her, else null. */
export function coachingCue(transcript: string): string | null {
  const toks = tokens(transcript);
  const phrase = promptNextToNumber(toks);
  if (phrase) {
    return `prompting word "${phrase}" next to a number`;
  }
  if (numberRepeatedAcrossPrompt(toks)) {
    return "same number repeated with a prompt word between";
  }
  if (promptThenRepeat(toks)) {
    return "prompting word followed by the same words said twice";
  }
  return null;
}
