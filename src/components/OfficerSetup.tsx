"use client";

import { useId } from "react";
import type { Lang, Loan } from "@/core/types";
import type { HealthResponse } from "@/lib/api-types";
import { LANG_OPTIONS, rupees, WEEKDAY_EN } from "./facts";
import { EarIcon, MicIcon, SpeakerIcon } from "./icons";
import { Miruku } from "./Miruku";
import { chipText, LAYERS } from "./providerLabels";

export type HealthState =
  | { state: "loading" }
  | { state: "ready"; health: HealthResponse }
  | { state: "error" };

interface Props {
  loan: Loan;
  lang: Lang;
  onLang: (lang: Lang) => void;
  health: HealthState;
  starting: boolean;
  startError: string | null;
  onStart: () => void;
}

function StatusChips({ health }: { health: HealthState }) {
  if (health.state === "loading") {
    return (
      <ul className="status-chips" aria-busy="true">
        <li className="status-chip">Checking speech, voice and grading…</li>
      </ul>
    );
  }
  if (health.state === "error") {
    return (
      <ul className="status-chips">
        <li className="status-chip" data-keyless="yes">
          Status unavailable · the check will use browser speech and samples
        </li>
      </ul>
    );
  }
  return (
    <ul className="status-chips">
      {LAYERS.map(({ layer, title, fallback }) => {
        const status = health.health.providers[layer];
        return (
          <li
            key={layer}
            className="status-chip"
            data-keyless={status.keyNotSet ? "yes" : "no"}
            title={status.note}
          >
            {chipText(title, fallback, status)}
          </li>
        );
      })}
    </ul>
  );
}

export function OfficerSetup({ loan, lang, onLang, health, starting, startError, onStart }: Props) {
  const langGroup = useId();

  return (
    <div className="setup">
      <header className="hero">
        <Miruku mood="idle" speaking={false} className="hero-mascot" />
        <div className="hero-text">
          <p className="wordmark">
            Samjha <span lang="hi">समझा</span>
          </p>
          <h1 className="hero-title">Say your loan back before you sign it</h1>
          <p className="hero-sub">
            Samjha explains each term aloud in her language. The loan unlocks only when she can say all six back.
          </p>
        </div>
      </header>

      <ol className="how" aria-label="How it works">
        <li className="how-step">
          <SpeakerIcon className="how-icon" />
          <span>She hears a term</span>
        </li>
        <li className="how-step">
          <MicIcon className="how-icon" />
          <span>She says it back</span>
        </li>
        <li className="how-step">
          <EarIcon className="how-icon" />
          <span>Loan unlocks at 6/6</span>
        </li>
      </ol>

      <section className="loan-card" aria-labelledby="loan-h">
        <div className="loan-head">
          <h2 id="loan-h" className="loan-name" lang="hi">
            {loan.borrowerName}
          </h2>
          <p className="loan-tag">Illustrative borrower</p>
        </div>
        <dl className="loan-sum">
          <div className="loan-line">
            <dt>Loan</dt>
            <dd>{rupees(loan.principal)}</dd>
          </div>
          <div className="loan-line loan-minus">
            <dt>Processing fee</dt>
            <dd>−{rupees(loan.fee)}</dd>
          </div>
          <div className="loan-line loan-minus">
            <dt>Insurance premium</dt>
            <dd>−{rupees(loan.insurancePremium)}</dd>
          </div>
          <div className="loan-line loan-total">
            <dt>Cash in hand</dt>
            <dd>{rupees(loan.cashInHand)}</dd>
          </div>
        </dl>
        <dl className="loan-terms">
          <div>
            <dt>Instalment</dt>
            <dd>
              {rupees(loan.instalment)} every {WEEKDAY_EN[loan.instalmentDay]}
            </dd>
          </div>
          <div>
            <dt>Weeks</dt>
            <dd>{loan.weeks}</dd>
          </div>
          <div>
            <dt>Total repaid</dt>
            <dd>{rupees(loan.totalRepayment)}</dd>
          </div>
          <div>
            <dt>Late penalty</dt>
            <dd>{rupees(loan.latePenaltyPerWeek)} per missed week</dd>
          </div>
          <div className="loan-wide">
            <dt>Insurance</dt>
            <dd>Clears the loan if she dies</dd>
          </div>
          <div className="loan-wide">
            <dt>Cooling-off</dt>
            <dd>{loan.coolingOffDays} days to refuse</dd>
          </div>
        </dl>
      </section>

      <fieldset className="lang-pick">
        <legend className="lang-legend">Her language</legend>
        <div className="lang-options">
          {LANG_OPTIONS.map((o) => (
            <label key={o.lang} className="lang-option">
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

      <section className="status" aria-label="Provider status">
        <StatusChips health={health} />
      </section>

      <div className="start">
        <button type="button" className="primary-btn start-btn" onClick={onStart} disabled={starting}>
          {starting ? "Starting…" : "Hand phone to Sunita ji"}
        </button>
        {startError && (
          <p className="start-error" role="alert">
            {startError}
          </p>
        )}
      </div>
    </div>
  );
}
