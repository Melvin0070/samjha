// What she said over Samjha's line, sorted by whether it should stop the line.
// A stop word stops it at once; a backchannel ("हाँ", "हम्म") is her listening
// and never stops it (R-TEL-9). Taken from the sktm voice agent's turn start.
// It sorts the `partial` words of a streaming recogniser. None is wired to the
// socket yet, so on a live call any speech over the line past 300 ms clears it.

export type Overlap = "stop" | "backchannel" | "speech";

const STOP_WORDS: ReadonlySet<string> = new Set([
  "रुको",
  "रुकिए",
  "रुकिये",
  "बस",
  "stop",
  "ruko",
  "ruk",
  "wait",
  "एक मिनट",
  "ek minute",
  "ek minat",
]);

const BACKCHANNELS: ReadonlySet<string> = new Set([
  "हाँ",
  "हां",
  "हा",
  "हम्म",
  "हम",
  "हूं",
  "अच्छा",
  "ठीक",
  "ठीक है",
  "जी",
  "haan",
  "han",
  "hmm",
  "hm",
  "achha",
  "accha",
  "theek",
  "ok",
  "okay",
]);

const PUNCTUATION = /[\p{P}\p{S}]/gu;
const SPACES = /\s+/g;

function normalise(text: string): string {
  return text.toLowerCase().replace(PUNCTUATION, " ").replace(SPACES, " ").trim();
}

export function classifyOverlap(text: string): Overlap {
  const said = normalise(text);
  if (said === "") {
    return "speech";
  }
  if (STOP_WORDS.has(said)) {
    return "stop";
  }
  for (const stop of STOP_WORDS) {
    if (said.startsWith(`${stop} `)) {
      return "stop";
    }
  }
  if (BACKCHANNELS.has(said)) {
    return "backchannel";
  }
  const words = said.split(" ");
  // "हाँ हाँ ठीक है": every word a backchannel is still only listening.
  const allBackchannel = words.every((word, i) => BACKCHANNELS.has(word) || BACKCHANNELS.has(`${words[i - 1]} ${word}`));
  return allBackchannel ? "backchannel" : "speech";
}
