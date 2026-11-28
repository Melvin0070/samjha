"use client";

import { useState } from "react";
import type { FactProgress, Speaker } from "@/core/types";
import type { ReleaseResponse, SessionView } from "@/lib/api-types";
import { postRelease } from "@/client/api";
import { factFace, langLabel, VERDICT_EN, verdictTone } from "./facts";
import { CheckIcon, FlagIcon, LockIcon, RetryIcon } from "./icons";
import { Miruku } from "./Miruku";
import { PetalBurst } from "./Petals";

const HASH_PREVIEW = 8;
const MASCOT_SIZE = 96;

const SPEAKER_EN: Record<Speaker, string> = {
  samjha: "Samjha",
  borrower: "Borrower",
  system: "System",
};

function factStatusText(f: FactProgress): string {
  if (f.status === "passed") return "passed";
  if (f.failures === 0) return "not reached";
  const misses = f.failures === 1 ? "1 miss" : `${f.failures} misses`;
  return f.status === "failed" ? `stopped after ${misses}` : misses;
}

type Release =
  | { state: "idle" }
  | { state: "sending" }
  | { state: "answered"; answer: ReleaseResponse }
  | { state: "error"; message: string };

interface Props {
  view: SessionView;
  token: string;
  onRestart: () => void;
}

export function ResultView({ view, token, onRestart }: Props) {
  const [release, setRelease] = useState<Release>({ state: "idle" });
  const passedCount = view.facts.filter((f) => f.status === "passed").length;
  const canRelease = view.status === "passed";
  const released = release.state === "answered" && release.answer.released;

  const onRelease = async () => {
    setRelease({ state: "sending" });
    try {
      const answer = await postRelease(token);
      setRelease({ state: "answered", answer });
    } catch (err) {
      setRelease({ state: "error", message: err instanceof Error ? err.message : "Release request failed" });
    }
  };

  let mood: "happy" | "tilt" | "idle" = "idle";
  if (canRelease) mood = "happy";
  else if (view.status === "branch_review") mood = "tilt";

  let heading = `${passedCount} of ${view.facts.length} understood`;
  if (canRelease) heading = "She said every term back";
  else if (view.status === "branch_review") heading = "Loan stays locked";

  return (
    <div className="result">
      <header className="result-head">
        <Miruku mood={mood} speaking={false} size={MASCOT_SIZE} />
        <div>
          <h1 className="result-title">{heading}</h1>
          <p className="result-sub">
            {view.loan.borrowerName}, {langLabel(view.lang)}, {passedCount}/{view.facts.length} facts passed
          </p>
        </div>
      </header>

      {view.status === "branch_review" && (
        <section className="review-banner" role="alert">
          <h2 className="review-title">Needs branch review</h2>
          <p>{view.reviewReason ?? "Samjha stopped the check before all six facts passed."}</p>
        </section>
      )}

      <section className="panel" aria-labelledby="facts-h">
        <h2 id="facts-h" className="panel-title">
          Facts
        </h2>
        <ul className="fact-list">
          {view.facts.map((f) => {
            const face = factFace(f.factId, view.loan);
            const ok = f.status === "passed";
            return (
              <li key={f.factId} className="fact-row" data-ok={ok ? "yes" : "no"}>
                <span className="fact-row-icon" aria-hidden="true">
                  {ok ? <CheckIcon /> : <RetryIcon />}
                </span>
                <span className="fact-row-name">{face.english}</span>
                <span className="fact-row-value">{face.figure}</span>
                <span className="fact-row-status">{factStatusText(f)}</span>
              </li>
            );
          })}
        </ul>
      </section>

      {view.coachingFlags.length > 0 && (
        <section className="panel panel-flags" aria-labelledby="flags-h">
          <h2 id="flags-h" className="panel-title">
            <FlagIcon className="panel-icon" /> Coaching flags
          </h2>
          <p className="panel-help">Someone else spoke during her answer. These stay on the record.</p>
          <ul className="flag-list">
            {view.coachingFlags.map((flag) => (
              <li key={flag.seq}>
                <strong>{factFace(flag.factId, view.loan).english}</strong>, turn {flag.seq}:{" "}
                <span lang={view.lang}>{flag.evidence}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="panel" aria-labelledby="ledger-h">
        <div className="panel-head">
          <h2 id="ledger-h" className="panel-title">
            Transcript
          </h2>
          <span className="ledger-badge" data-ok={view.ledgerValid ? "yes" : "no"}>
            {view.ledgerValid ? "ledger verified" : "ledger broken"}
          </span>
        </div>
        <ol className="ledger">
          {view.ledger.map((t) => {
            const verdictText = t.verdict ? VERDICT_EN[t.verdict] : null;
            return (
              <li key={t.seq} className="turn" data-speaker={t.speaker}>
                <div className="turn-meta">
                  <span className="turn-speaker">{SPEAKER_EN[t.speaker]}</span>
                  {verdictText && (
                    <span className="turn-verdict" data-tone={verdictTone(t.verdict)}>
                      {verdictText}
                    </span>
                  )}
                  <code className="turn-hash" title={t.hash}>
                    #{t.hash.slice(0, HASH_PREVIEW)}
                  </code>
                </div>
                <p className="turn-orig" lang={t.lang}>
                  {t.textOrig || "…"}
                </p>
                {t.textEn && <p className="turn-en">{t.textEn}</p>}
              </li>
            );
          })}
        </ol>
      </section>

      <section className="release" aria-live="polite">
        <div className="release-btn-wrap">
          <button
            type="button"
            className="primary-btn release-btn"
            data-released={released ? "yes" : "no"}
            disabled={!canRelease || release.state === "sending" || released}
            onClick={() => void onRelease()}
          >
            {!canRelease && <LockIcon className="btn-icon" />}
            {released ? "Loan released" : "Release loan"}
          </button>
          {released && <PetalBurst />}
        </div>
        {!canRelease && <p className="release-help">Unlocks only after all six facts pass.</p>}
        {release.state === "answered" && (
          <p className="release-answer" data-ok={release.answer.released ? "yes" : "no"}>
            {release.answer.released ? "Released: " : "Refused: "}
            {release.answer.reason}.
            {release.answer.ledgerHead && (
              <>
                {" "}
                Ledger head <code>#{release.answer.ledgerHead.slice(0, HASH_PREVIEW)}</code>.
              </>
            )}
          </p>
        )}
        {release.state === "error" && <p className="release-answer" data-ok="no">{release.message}</p>}
        {canRelease && (
          <p className="release-help">
            She may still refuse within {view.loan.coolingOffDays} days.
          </p>
        )}
      </section>

      <button type="button" className="secondary-btn" onClick={onRestart}>
        Start over
      </button>
    </div>
  );
}
