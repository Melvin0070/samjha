// Test helpers: the keyless grading pipeline a route runs before calling step().
import { combine, gradeDeterministic, rulesMeaning } from "./grader";
import { SEED_LOAN } from "./loan";
import type { AnswerEvent, FactId, FactProgress, GradeResult, Loan, SessionState } from "./types";

const DEFAULT_DURATION_SEC = 2;
export const FIXED_TS = "2026-01-01T00:00:00.000Z";

export function freshProgress(factId: FactId): FactProgress {
  return { factId, status: "pending", failures: 0, conceptsPassed: [] };
}

export interface GradeOpts {
  progress?: FactProgress;
  pendingReadback?: number | null;
  durationSec?: number | null;
  loan?: Loan;
  /** Simulates an unsure meaning check. */
  confidence?: number;
}

export function gradeText(factId: FactId, text: string, opts: GradeOpts = {}): GradeResult {
  const loan = opts.loan ?? SEED_LOAN;
  const det = gradeDeterministic(factId, text, loan);
  const rules = rulesMeaning(det, factId, loan);
  const meaning = opts.confidence === undefined ? rules : { ...rules, confidence: opts.confidence };
  return combine(det, meaning, {
    progress: opts.progress ?? freshProgress(factId),
    pendingReadback: opts.pendingReadback ?? null,
    durationSec: opts.durationSec === undefined ? DEFAULT_DURATION_SEC : opts.durationSec,
    loan,
  });
}

/** Grades `text` against the session's current fact and wraps it as an event. */
export function answerFor(
  state: SessionState,
  text: string,
  opts: { coaching?: string | null; durationSec?: number | null; confidence?: number } = {},
): AnswerEvent {
  const progress = state.facts[state.factIndex];
  if (!progress) {
    throw new Error("Session has no current fact");
  }
  const grade = gradeText(progress.factId, text, {
    progress,
    pendingReadback: state.pendingReadback,
    durationSec: opts.durationSec,
    loan: state.loan,
    confidence: opts.confidence,
  });
  return { type: "answer", transcript: text, textEn: "", grade, channel: "voice", coaching: opts.coaching ?? null, ts: FIXED_TS };
}
