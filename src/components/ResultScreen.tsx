"use client";

import { useState } from "react";
import type { FactProgress, Speaker } from "@/core/types";
import type { ReleaseResponse, SessionView } from "@/lib/api-types";
import { postRelease } from "@/client/api";
import { factFace, langLabel, VERDICT_EN, verdictTone } from "./facts";
import { CheckIcon, LockIcon } from "./icons";

const HASH_PREVIEW = 8;

const SPEAKER_EN: Record<Speaker, string> = {
  samjha: "Samjha",
  borrower: "Borrower",
  system: "System",
};

function factStatusText(f: FactProgress): string {
  if (f.status === "passed") return f.failures === 0 ? "first try" : `${f.failures + 1} tries`;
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

export function ResultScreen({ view, token, onRestart }: Props) {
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

  let heading = "Check ended early";
  let detail = "The loan stays locked.";
  if (canRelease) {
    heading = "She said every term back";
    detail = `She may still refuse within ${view.loan.coolingOffDays} days.`;
  } else if (view.status === "branch_review") {
    heading = "Needs branch review";
    detail = view.reviewReason ?? "Samjha stopped the check before all six terms passed.";
  }

  return (
    <div className="result-grid">
      <div className="result-main">
        <header className="verdict panel" data-status={view.status} role={view.status === "branch_review" ? "alert" : undefined}>
          <p className="verdict-count figure">
            {passedCount}/{view.facts.length}
          </p>
          <h1>{heading}</h1>
          <p>{detail}</p>
          <p>
            <span lang="hi">{view.loan.borrowerName}</span>, {langLabel(view.lang)}
          </p>
        </header>

        <section aria-labelledby="facts-h">
          <h2 id="facts-h" className="section-title">
            Terms
          </h2>
          <ul className="rows">
            {view.facts.map((f) => {
              const face = factFace(f.factId, view.loan);
              const ok = f.status === "passed";
              return (
                <li key={f.factId} className="row" data-ok={ok ? "yes" : "no"}>
                  <span className="row-mark" aria-hidden="true">
                    {ok && <CheckIcon />}
                  </span>
                  <span className="row-name">{face.english}</span>
                  <span className="row-value">{face.figure}</span>
                  <span className="row-status">{factStatusText(f)}</span>
                </li>
              );
            })}
          </ul>
        </section>

        {view.coachingFlags.length > 0 && (
          <section className="flags pop" aria-labelledby="flags-h">
            <h2 id="flags-h" className="section-title">
              Coaching flags
            </h2>
            <ul>
              {view.coachingFlags.map((flag) => (
                <li key={flag.seq}>
                  <strong>{factFace(flag.factId, view.loan).english}</strong>, turn {flag.seq}:{" "}
                  <span lang={view.lang}>{flag.evidence}</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className="dock" aria-live="polite">
          <button
            type="button"
            className="key key-tota key-wide"
            disabled={!canRelease || release.state === "sending" || released}
            onClick={() => void onRelease()}
          >
            {canRelease ? null : <LockIcon />}
            {released ? "Loan released" : "Release loan"}
          </button>
          {!canRelease && <p className="release-note">Unlocks at six of six</p>}
          {release.state === "answered" && (
            <p className="release-note" data-ok={release.answer.released ? "yes" : "no"}>
              {release.answer.released && release.answer.demo && "Demo release: "}
              {release.answer.released && !release.answer.demo && "Released: "}
              {!release.answer.released && "Refused: "}
              {release.answer.reason}.
              {release.answer.ledgerHead && <> Ledger head #{release.answer.ledgerHead.slice(0, HASH_PREVIEW)}.</>}
            </p>
          )}
          {release.state === "error" && (
            <p className="release-note" data-ok="no">
              {release.message}
            </p>
          )}
          <button type="button" className="link-btn" onClick={onRestart}>
            Start a new check
          </button>
        </section>
      </div>

      <section className="result-side" aria-labelledby="ledger-h">
        <div>
          <div className="ledger-head">
            <h2 id="ledger-h" className="section-title">
              Transcript
            </h2>
            <span className="tag" data-tone={view.ledgerValid ? "pass" : "bad"}>
              {view.ledgerValid ? "verified" : "broken"}
            </span>
          </div>
          <ol className="ledger">
            {view.ledger.map((t) => (
              <li key={t.seq} className="turn" data-speaker={t.speaker}>
                <div className="turn-meta">
                  <span>{SPEAKER_EN[t.speaker]}</span>
                  {t.verdict && (
                    <span className="tag" data-tone={verdictTone(t.verdict)}>
                      {VERDICT_EN[t.verdict]}
                    </span>
                  )}
                  <span className="turn-hash" title={t.hash}>
                    #{t.hash.slice(0, HASH_PREVIEW)}
                  </span>
                </div>
                <p lang={t.lang}>{t.textOrig || "…"}</p>
                {t.textEn && <p className="turn-en">{t.textEn}</p>}
              </li>
            ))}
          </ol>
        </div>
      </section>
    </div>
  );
}
