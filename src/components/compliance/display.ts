import type { FinishedOutcome, FinishedRecord } from "@/app/api/_lib/record";

const SECONDS_PER_MINUTE = 60;
const MS_PER_SECOND = 1000;
const PASS = /\bpass$/;
const FAIL = /\bfail$/;
const FIRST_WORD = /^\S+/;

export const outcomes: Record<FinishedOutcome, string> = {
  passed: "Passed", changed: "Changed", declined: "Declined", branch_review: "Review", not_finished: "Not finished",
};

export const insurance: Record<NonNullable<FinishedRecord["insurance"]>, string> = {
  chosen: "Chosen", not_chosen: "Not chosen", pending: "Pending", removed: "Removed", not_offered: "Not offered",
};

export function elapsed(ms: number) {
  const seconds = Math.round(ms / MS_PER_SECOND);
  if (seconds < SECONDS_PER_MINUTE) return `${seconds}s`;
  return `${Math.floor(seconds / SECONDS_PER_MINUTE)}m ${String(seconds % SECONDS_PER_MINUTE).padStart(2, "0")}s`;
}

export function changeWord(text: string) {
  if (PASS.test(text)) return text.replace(PASS, "fail");
  if (FAIL.test(text)) return text.replace(FAIL, "pass");
  return text.replace(FIRST_WORD, "Edited");
}

export function sealResult(result: { valid: boolean; brokenTurn: number | null }) {
  if (result.valid) return "Seal verified";
  if (result.brokenTurn === null) return "Seal broken";
  return `Seal broken at turn ${result.brokenTurn + 1}`;
}
