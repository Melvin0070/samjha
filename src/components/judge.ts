import type { Speaker, Turn } from "@/core/types";

const MS_PER_SECOND = 1000;
const SECONDS_PER_MINUTE = 60;
/** Enough of the record to follow the last exchange or two without scrolling. */
export const JUDGE_LINES = 6;

export interface JudgeLine {
  seq: number;
  speaker: Exclude<Speaker, "system">;
  textEn: string;
}

/** The latest lines of both speakers in English, oldest first (R-VOICE-11). */
export function recentEnglish(ledger: Turn[], count = JUDGE_LINES): JudgeLine[] {
  const lines: JudgeLine[] = [];
  for (const turn of ledger) {
    if (turn.speaker === "system" || turn.textEn === "") continue;
    lines.push({ seq: turn.seq, speaker: turn.speaker, textEn: turn.textEn });
  }
  return lines.slice(-count);
}

/** Time from the first line of the check to its last, from the server's own timestamps (R-VOICE-12). */
export function elapsedMs(ledger: Turn[]): number | null {
  const first = ledger.at(0);
  const last = ledger.at(-1);
  if (!first || !last) return null;
  const ms = Date.parse(last.ts) - Date.parse(first.ts);
  return Number.isFinite(ms) && ms >= 0 ? ms : null;
}

/** "4 min 05 s", or "12 s" under a minute. */
export function formatElapsed(ms: number): string {
  const total = Math.round(ms / MS_PER_SECOND);
  const minutes = Math.floor(total / SECONDS_PER_MINUTE);
  const seconds = total % SECONDS_PER_MINUTE;
  if (minutes === 0) return `${seconds} s`;
  return `${minutes} min ${String(seconds).padStart(2, "0")} s`;
}

/** "1.2 s" for step times. */
export function formatSeconds(ms: number): string {
  return `${(ms / MS_PER_SECOND).toFixed(1)} s`;
}
