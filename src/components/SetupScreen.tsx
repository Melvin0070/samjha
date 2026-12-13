"use client";

import Image from "next/image";
import { useId } from "react";
import type { ReactNode } from "react";
import type { Lang, Loan } from "@/core/types";
import type { HealthResponse } from "@/lib/api-types";
import { STORIES } from "@/agent/stories";
import type { Story } from "@/agent/stories";
import { factFace, LANG_OPTIONS, rupees } from "./facts";
import { LAYERS, providerName } from "./providerLabels";

export type HealthState =
  | { state: "loading" }
  | { state: "ready"; health: HealthResponse }
  | { state: "error" };

interface Props {
  loan: Loan;
  /** Every loan the officer can pick. */
  loans: readonly Loan[];
  onLoan: (loanId: string) => void;
  /** Recorded conversations and sample answers exist for the first loan only. */
  hasRecordings: boolean;
  lang: Lang;
  onLang: (lang: Lang) => void;
  health: HealthState;
  starting: boolean;
  startError: string | null;
  /** null starts the live voice; a story plays a recorded conversation. */
  onStart: (story: Story | null) => void;
}

function Checks({ health }: { health: HealthState }) {
  let rows: ReactNode;
  if (health.state === "loading") {
    rows = <li className="check">checking…</li>;
  } else if (health.state === "error") {
    rows = (
      <li className="check" data-keyless="yes">
        status did not load
      </li>
    );
  } else {
    rows = LAYERS.map(({ layer, title, fallback }) => {
      const status = health.health.providers[layer];
      return (
        <li key={layer} className="check" data-keyless={status.keyNotSet ? "yes" : "no"} title={status.keyNotSet ? fallback : status.note}>
          {title}: {status.keyNotSet ? "key not set" : providerName(status.active)}
        </li>
      );
    });
  }
  return (
    <ul className="checks" aria-label="Providers" aria-busy={health.state === "loading"}>
      {rows}
    </ul>
  );
}

export function SetupScreen({ loan, lang, onLang, health, starting, startError, onStart, loans, onLoan, hasRecordings }: Props) {
  const langGroup = useId();
  const loanGroup = useId();
  // The live check plays issued audio and needs only the recognisers, not the voice model.
  const liveReady = health.state === "ready" && !health.health.providers.asr.keyNotSet;
  const liveKeyMissing = health.state === "ready" && !liveReady;

  return (
    <div className="setup-grid">
      <section className="scene">
        <Image className="scene-art" src="/scenes/hear.webp" alt="" fill sizes="(min-width: 900px) 640px, 100vw" preload />
        <h1>She says it back.<br />Then the loan unlocks.</h1>
      </section>

      <div className="desk">
        <section className="passbook pop" aria-labelledby="loan-h">
          <div className="passbook-head">
            <h2 id="loan-h" className="passbook-name" lang="hi">
              {loan.borrowerName}
            </h2>
            <span className="tag">Illustrative</span>
          </div>
          <dl className="sum">
            <div className="sum-line">
              <dt>Loan</dt>
              <dd>{rupees(loan.principal)}</dd>
            </div>
            <div className="sum-line">
              <dt>Fee</dt>
              <dd>−{rupees(loan.fee)}</dd>
            </div>
            <div className="sum-line">
              <dt>Insurance</dt>
              <dd>−{rupees(loan.insurancePremium)}</dd>
            </div>
            <div className="sum-line sum-total">
              <dt>Cash in hand</dt>
              <dd className="figure">{rupees(loan.cashInHand)}</dd>
            </div>
          </dl>
          <dl className="terms">
            <div>
              <dt>Instalment</dt>
              <dd>
                {rupees(loan.instalment)} {factFace("instalment", loan).officer}
              </dd>
            </div>
            <div>
              <dt>{loan.cadence === "month" ? "Months" : "Weeks"}</dt>
              <dd>{loan.weeks}</dd>
            </div>
            <div>
              <dt>Total repaid</dt>
              <dd>{rupees(loan.totalRepayment)}</dd>
            </div>
            <div>
              <dt>Late penalty</dt>
              <dd>{rupees(loan.latePenaltyPerWeek)} a missed {loan.cadence === "month" ? "month" : "week"}</dd>
            </div>
            <div>
              <dt>Insurance</dt>
              <dd>clears loan on death</dd>
            </div>
            {(loan.clauses ?? []).map((c) => (
              <div key={c.factId}>
                <dt>{factFace(c.factId, loan).english}</dt>
                <dd>{factFace(c.factId, loan).officer}</dd>
              </div>
            ))}
            <div>
              <dt>Cooling-off</dt>
              <dd>{loan.coolingOffDays} days</dd>
            </div>
          </dl>
        </section>

        <fieldset>
          <legend className="field-title">Loan</legend>
          <div className="langs">
            {loans.map((option) => (
              <label key={option.id} className="lang">
                <input
                  type="radio"
                  name={loanGroup}
                  value={option.id}
                  checked={loan.id === option.id}
                  onChange={() => onLoan(option.id)}
                />
                <span className="lang-native" lang="hi">
                  {option.borrowerName}
                </span>
                <span className="lang-en">{rupees(option.principal)}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset>
          <legend className="field-title">Her language</legend>
          <div className="langs">
            {LANG_OPTIONS.map((o) => (
              <label key={o.lang} className="lang">
                <input
                  type="radio"
                  name={langGroup}
                  value={o.lang}
                  checked={lang === o.lang}
                  onChange={() => onLang(o.lang)}
                />
                <span className="lang-native" lang={o.lang}>
                  {o.native}
                </span>
                <span className="lang-en">{o.english}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <Checks health={health} />

        <div className="dock">
          <button type="button" className="key key-wide" onClick={() => onStart(null)} disabled={starting || (!liveReady && hasRecordings)}>
            {starting ? "Starting…" : "Hand over the phone"}
          </button>
          {liveKeyMissing && (
            <p className="stories-label">
              {hasRecordings
                ? "The live check needs a speech recognition key. Without one, play a recording: every turn is still graded."
                : "This loan has no recordings, and the live check needs a speech recognition key. Hand over the phone and answer from the officer panel."}
            </p>
          )}
          {hasRecordings ? (
            <div className="stories">
              <span className="stories-label">or play a recording</span>
              {STORIES.map((story) => (
                <button
                  key={story.id}
                  type="button"
                  className="key key-quiet key-small"
                  onClick={() => onStart(story)}
                  disabled={starting}
                  title={story.blurb}
                >
                  {story.title}
                </button>
              ))}
            </div>
          ) : (
            !liveKeyMissing && (
              <p className="stories-label">Recordings and sample answers are of the first loan. This one runs on the live voice or typed answers.</p>
            )
          )}
          {startError && (
            <p className="alert" role="alert">
              {startError}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
