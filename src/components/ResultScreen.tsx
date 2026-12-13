"use client";

import { useState } from "react";
import type { FactProgress, Speaker } from "@/core/types";
import type { ReleaseResponse, SessionView } from "@/lib/api-types";
import { postRelease } from "@/client/api";
import { factFace, langLabel, rupees, VERDICT_EN, verdictTone } from "./facts";
import { CheckIcon, LockIcon } from "./icons";
import { elapsedMs, formatElapsed } from "./judge";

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

const KEPT: ReadonlySet<string> = new Set(["pass", "partial", "readback"]);

/**
 * What she said for each term she passed, in her own words. A term can be said
 * over several turns (the amount, then the day; a figure, then "हाँ" to its
 * read-back), so every turn that counted towards it is shown, not only the last.
 */
function herWords(view: SessionView): { factId: FactProgress["factId"]; text: string; textEn: string }[] {
  const said: { factId: FactProgress["factId"]; text: string; textEn: string }[] = [];
  for (const fact of view.facts) {
    if (fact.status !== "passed") {
      continue;
    }
    const from = fact.factId === "cash_in_hand" && view.signing?.insurance === "removed"
      ? view.ledger.findLastIndex((turn) => turn.speaker === "system") + 1 : 0;
    const turns = view.ledger.slice(from).filter(
      (t) => t.speaker === "borrower" && t.factId === fact.factId && t.verdict !== null && KEPT.has(t.verdict),
    );
    const texts = [...new Set(turns.map((t) => t.textOrig).filter((text) => text !== ""))];
    if (texts.length > 0) {
      const glosses = [...new Set(turns.map((t) => t.textEn).filter((text) => text !== ""))];
      said.push({ factId: fact.factId, text: texts.join(" · "), textEn: glosses.join(" · ") });
    }
  }
  return said;
}

/** The record as a file the lender can keep: the terms, every turn with its hash, and the server's seal. */
function downloadRecord(view: SessionView): void {
  const record = {
    borrower: view.loan.borrowerName,
    loan: view.loan,
    language: view.lang,
    status: view.status,
    demonstration: true,
    signing: view.signing,
    terms: view.facts,
    coachingFlags: view.coachingFlags,
    ledger: view.ledger,
    ledgerValid: view.ledgerValid,
    ledgerSeal: view.ledgerSeal ?? null,
  };
  const url = URL.createObjectURL(new Blob([JSON.stringify(record, null, 2)], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `samjha-record-${view.loan.id}.json`;
  link.click();
  URL.revokeObjectURL(url);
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
  /** Opens Ask Samjha for this borrower's loan. */
  onAsk: () => void;
  onRevise: () => Promise<void>;
}

export function ResultScreen({ view, token, onRestart, onAsk, onRevise }: Props) {
  const [release, setRelease] = useState<Release>({ state: "idle" });
  const [revising, setRevising] = useState(false);
  const [revisionError, setRevisionError] = useState<string | null>(null);
  const passedCount = view.facts.filter((f) => f.status === "passed").length;
  const canRelease = view.status === "passed" && (view.signing === undefined ||
    ["chosen", "removed", "not_offered"].includes(view.signing.insurance));
  const canRevise = view.status === "changed" && view.signing?.insurance === "not_chosen";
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

  const revise = async () => {
    setRevising(true);
    setRevisionError(null);
    try {
      await onRevise();
    } catch (err) {
      setRevisionError(err instanceof Error ? err.message : "Could not revise the loan.");
      setRevising(false);
    }
  };

  let heading = "Check ended early";
  let detail = "The demo loan stays locked.";
  if (canRelease) {
    heading = view.signing?.insurance === "removed" ? "Revised terms confirmed" : "Check complete";
    detail = "Eligible for a demo release. No funds will move.";
  } else if (canRevise) {
    heading = "Loan needs a change";
    detail = `She did not choose the ${rupees(view.signing?.quotedPremium ?? 0)} insurance. The branch can remove it and recheck the cash in hand.`;
  } else if (view.status === "declined") {
    heading = "She declined the loan";
    detail = "The check is closed. No release.";
  } else if (view.status === "branch_review") {
    heading = "Needs branch review";
    detail = view.reviewReason ?? "Samjha stopped the check before all six terms passed.";
  }

  const elapsed = elapsedMs(view.ledger);

  return (
    <div className="result-grid">
      <div className="result-main">
        <header className="verdict" data-status={view.status} role={view.status === "branch_review" ? "alert" : undefined}>
          <div className="verdict-card">
          <p className="verdict-count figure">
            {passedCount}/{view.facts.length}
          </p>
          <h1>{heading}</h1>
          <p>{detail}</p>
          <span className="tag">Synthetic demonstration · no real payout</span>
          <p>
            <span lang="hi">{view.loan.borrowerName}</span>, {langLabel(view.lang)}
          </p>
          {elapsed !== null && <p className="verdict-time">The check took {formatElapsed(elapsed)}.</p>}
          </div>
        </header>

        <section aria-labelledby="facts-h">
          <h2 id="facts-h" className="section-title">
            Terms
          </h2>
          <ul className="rows">
            {view.facts.map((f) => {
              const face = factFace(f.factId, view.loan);
              const ok = f.status === "passed";
              const removed = f.factId === "insurance" && view.signing?.insurance === "removed";
              return (
                <li key={f.factId} className="row" data-ok={ok ? "yes" : "no"}>
                  <span className="row-mark" aria-hidden="true">
                    {ok && <CheckIcon />}
                  </span>
                  <span className="row-name">{face.english}</span>
                  <span className="row-value">{removed ? "Removed" : face.figure}</span>
                  <span className="row-status">{removed ? "Not on revised loan" : factStatusText(f)}</span>
                </li>
              );
            })}
          </ul>
        </section>

        {herWords(view).length > 0 && (
          <section aria-labelledby="words-h">
            <h2 id="words-h" className="section-title">
              In her words
            </h2>
            <ul className="stack">
              {herWords(view).map((said) => (
                <li key={said.factId} className="stack-item">
                  <span className="stack-label">{factFace(said.factId, view.loan).english}</span>
                  <p lang={view.lang}>{said.text}</p>
                  {said.textEn && <p className="turn-en">{said.textEn}</p>}
                </li>
              ))}
            </ul>
          </section>
        )}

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
          {canRevise && <button type="button" className="key key-wide" onClick={() => void revise()} disabled={revising}>
            {revising ? "Issuing revised terms…" : "Remove insurance and recheck"}
          </button>}
          {revisionError && <p className="release-note" role="alert">{revisionError}</p>}
          <button
            type="button"
            className="key key-go key-wide"
            disabled={!canRelease || release.state === "sending" || released}
            onClick={() => void onRelease()}
          >
            {canRelease ? null : <LockIcon />}
            {released ? "Demo release recorded" : "Record demo release"}
          </button>
          {!canRelease && <p className="release-note">Release is locked.</p>}
          {release.state === "answered" && (
            <p className="release-note" data-ok={release.answer.released ? "yes" : "no"}>
              {release.answer.released && "Demo release: "}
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
          <button type="button" className="link-btn" onClick={() => downloadRecord(view)}>
            Download the record
          </button>
          <button type="button" className="link-btn" onClick={onAsk}>
            Ask Samjha about this loan
          </button>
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
