"use client";

import Link from "next/link";
import { useState } from "react";
import type { FactProgress, Speaker, StatedNeed } from "@/core/types";
import type { ReleaseResponse, SessionView } from "@/lib/api-types";
import { postRelease } from "@/client/api";
import type { AfterView } from "./flow/AfterNav";
import { outcomeOf } from "./flow/steps";
import { factFace, langLabel, VERDICT_EN, verdictTone } from "./facts";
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

type Sending = { state: "idle" } | { state: "sending" } | { state: "error"; message: string };

interface Props {
  view: SessionView;
  token: string;
  /** Her stated need, when an application came before this check. */
  need: StatedNeed | null;
  released: ReleaseResponse | null;
  onReleased: (answer: ReleaseResponse) => void;
  onGo: (view: AfterView) => void;
  onRestart: () => void;
  onRevise: () => Promise<void>;
}

/** What comes after a release: her own line, and the record the lender keeps. */
function NextSteps({ view, onGo }: { view: SessionView; onGo: (view: AfterView) => void }) {
  return (
    <section aria-labelledby="next-h">
      <h2 id="next-h" className="section-title">What happens next</h2>
      <ul className="next-list">
        <li>
          <button type="button" className="story pop" onClick={() => onGo("ask")}>
            <strong>She asks about her loan</strong>
            <span>Samjha answers from her own record.</span>
          </button>
        </li>
        <li>
          <button type="button" className="story pop" onClick={() => onGo("cases")}>
            <strong>She reports an extra charge</strong>
            <span>She gets a complaint number and a date.</span>
          </button>
        </li>
        <li>
          <Link className="story pop" href="/compliance" prefetch={false}>
            <strong>Compliance sees this check</strong>
            <span>The sealed record, its outcome and any flags.</span>
          </Link>
        </li>
        <li>
          <button type="button" className="story pop" onClick={() => downloadRecord(view)}>
            <strong>Download the record</strong>
            <span>Every turn with its hash, as a file.</span>
          </button>
        </li>
      </ul>
    </section>
  );
}

export function ResultScreen({ view, token, need, released: answer, onReleased, onGo, onRestart, onRevise }: Props) {
  const [sending, setSending] = useState<Sending>({ state: "idle" });
  const [revising, setRevising] = useState(false);
  const [revisionError, setRevisionError] = useState<string | null>(null);
  const passedCount = view.facts.filter((f) => f.status === "passed").length;
  const { kind, heading, detail } = outcomeOf(view, need);
  const canRelease = kind === "release";
  const released = answer?.released === true;
  const said = herWords(view);
  const elapsed = elapsedMs(view.ledger);

  const onRelease = async () => {
    setSending({ state: "sending" });
    try {
      onReleased(await postRelease(token));
      setSending({ state: "idle" });
    } catch (err) {
      setSending({ state: "error", message: err instanceof Error ? err.message : "Release request failed" });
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

  return (
    <div className="result-grid">
      <div className="result-main">
        <header className="verdict" data-status={view.status} role={view.status === "branch_review" ? "alert" : undefined}>
          <div className="verdict-card">
            <p className="verdict-count figure">
              {passedCount}/{view.facts.length}
            </p>
            <h1>{released ? "Demo loan released" : heading}</h1>
            <p>{released ? "Recorded as a demonstration. No funds moved." : detail}</p>
            <p>
              <span lang="hi">{view.loan.borrowerName}</span>, {langLabel(view.lang)}
              {elapsed !== null && <> · {formatElapsed(elapsed)}</>}
            </p>
            <span className="tag">Synthetic demonstration · no real payout</span>
          </div>
        </header>

        <section className="decide" aria-live="polite">
          {kind === "revise" && (
            <button type="button" className="key key-wide" onClick={() => void revise()} disabled={revising}>
              {revising ? "Issuing revised terms…" : "Remove insurance and recheck"}
            </button>
          )}
          {revisionError && <p className="release-note" data-ok="no" role="alert">{revisionError}</p>}
          {!released && (
            <button type="button" className="key key-go key-wide" disabled={!canRelease || sending.state === "sending"} onClick={() => void onRelease()}>
              {!canRelease && <LockIcon />}
              {canRelease ? "Record demo release" : "Release is locked"}
            </button>
          )}
          {answer && (
            <p className="release-note" data-ok={released ? "yes" : "no"}>
              {released ? "Demo release: " : "Refused: "}
              {answer.reason}.
              {answer.ledgerHead && <> Ledger head #{answer.ledgerHead.slice(0, HASH_PREVIEW)}.</>}
            </p>
          )}
          {sending.state === "error" && <p className="release-note" data-ok="no">{sending.message}</p>}
          <button type="button" className={canRelease && !released ? "link-btn" : "key key-quiet key-wide"} onClick={onRestart}>
            Start a new check
          </button>
        </section>

        {released && <NextSteps view={view} onGo={onGo} />}
      </div>

      <div className="result-side">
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

        {said.length > 0 && (
          <section aria-labelledby="words-h">
            <h2 id="words-h" className="section-title">
              In her words
            </h2>
            <ul className="stack">
              {said.map((line) => (
                <li key={line.factId} className="stack-item">
                  <span className="stack-label">{factFace(line.factId, view.loan).english}</span>
                  <p lang={view.lang}>{line.text}</p>
                  {line.textEn && <p className="turn-en">{line.textEn}</p>}
                </li>
              ))}
            </ul>
          </section>
        )}

        <details className="transcript">
          <summary>
            Transcript · {view.ledger.length} turns
            <span className="tag" data-tone={view.ledgerValid ? "pass" : "bad"}>
              {view.ledgerValid ? "verified" : "broken"}
            </span>
          </summary>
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
        </details>
        {!released && (
          <button type="button" className="link-btn justify-self-start" onClick={() => downloadRecord(view)}>Download the record</button>
        )}
      </div>
    </div>
  );
}
