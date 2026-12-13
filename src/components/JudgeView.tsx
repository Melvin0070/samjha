"use client";

import type { Conversation } from "@/agent/conversation";
import { VERDICT_EN } from "./facts";
import { elapsedMs, formatElapsed, formatSeconds, recentEnglish } from "./judge";

const SPEAKER_EN = { samjha: "Samjha", borrower: "Her" } as const;

/**
 * The judge at work, for the officer and a juror: both speakers in English, what
 * each recogniser heard, the verdict with the grader's reason, and where the time
 * went (R-VOICE-11). Her screen carries none of this (R-VOICE-1).
 */
export function JudgeView({ conversation }: { conversation: Conversation }) {
  const { view, readings, lastVerdict, judge } = conversation;
  const lines = recentEnglish(view.ledger);
  const elapsed = elapsedMs(view.ledger);
  return (
    <section className="judge" aria-label="How Samjha judged">
      <h3 className="field-title">
        In English{elapsed !== null && <span className="judge-clock"> · {formatElapsed(elapsed)}</span>}
      </h3>
      <ol className="judge-lines" aria-live="polite">
        {lines.map((l) => (
          <li key={l.seq} data-speaker={l.speaker}>
            <b>{SPEAKER_EN[l.speaker]}</b> {l.textEn}
          </li>
        ))}
      </ol>
      {readings.length > 0 && (
        <dl className="readings judge-readings" aria-label="What each recogniser heard">
          {readings.map((r) => (
            <div key={r.provider}>
              <dt>{r.provider}</dt>
              <dd lang={view.lang}>{r.text === "" ? "…" : r.text}</dd>
            </div>
          ))}
        </dl>
      )}
      {lastVerdict && judge && (
        <p className="judge-verdict">
          <b>{VERDICT_EN[lastVerdict]}</b>: {judge.reason}
        </p>
      )}
      {judge && (
        <p className="officer-meta">
          Heard {formatSeconds(judge.timings.hearMs)} · graded {formatSeconds(judge.timings.gradeMs)} · lines{" "}
          {formatSeconds(judge.timings.linesMs)} · total {formatSeconds(judge.checkMs)}
        </p>
      )}
    </section>
  );
}
