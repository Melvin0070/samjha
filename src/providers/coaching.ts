import type { CoachingDetector } from "./types";

const PROMPT_WORDS = "बोलो|बोल दो|बोल दीजिए|बोलिए|कह दो|कहो|bolo|bol do|bol de|kah do|kaho";
const NUMBER_TOKEN = "[0-9०-९]+|सौ|हज़ार|हजार|sau|hazaar|hazar|lakh|लाख";
const MAX_GAP = 25;

const PROMPT_NEAR_NUMBER = new RegExp(
  `(?:(?:${PROMPT_WORDS})[^0-9०-९]{0,${MAX_GAP}}(?:${NUMBER_TOKEN})|(?:${NUMBER_TOKEN})[^0-9०-९]{0,${MAX_GAP}}(?:${PROMPT_WORDS}))`,
  "iu",
);
const DIGIT_RUN = /[0-9०-९]+/gu;
const PROMPT_ONLY = new RegExp(`(?:${PROMPT_WORDS})`, "iu");

function repeatedAcrossPrompt(transcript: string): boolean {
  let prev: RegExpMatchArray | null = null;
  for (const run of transcript.matchAll(DIGIT_RUN)) {
    if (prev && prev[0] === run[0]) {
      const between = transcript.slice((prev.index ?? 0) + prev[0].length, run.index ?? 0);
      if (PROMPT_ONLY.test(between)) {
        return true;
      }
    }
    prev = run;
  }
  return false;
}

export function heuristicEvidence(transcript: string): string | null {
  const near = PROMPT_NEAR_NUMBER.exec(transcript);
  if (near) {
    return `prompting words near a number: "${near[0].trim()}"`;
  }
  if (repeatedAcrossPrompt(transcript)) {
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
