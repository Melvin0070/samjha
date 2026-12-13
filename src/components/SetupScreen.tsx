"use client";

import Image from "next/image";
import { useId } from "react";
import type { Lang, Loan } from "@/core/types";
import type { HealthResponse } from "@/lib/api-types";
import { STORIES } from "@/agent/stories";
import type { Story } from "@/agent/stories";
import { CallPanel } from "./call/CallPanel";
import { SimulatedCall } from "./call/SimulatedCall";
import { factFace, LANG_OPTIONS, rupees } from "./facts";
import { SystemStatus } from "./flow/SystemStatus";
import type { Way } from "./flow/steps";

export type HealthState =
  | { state: "loading" }
  | { state: "ready"; health: HealthResponse }
  | { state: "error" };

const WAYS: readonly { way: Way; label: string; hint: string }[] = [
  { way: "voice", label: "On this phone", hint: "She speaks" },
  { way: "call", label: "By phone call", hint: "Voice only" },
  { way: "recording", label: "Recording", hint: "A sample check" },
];

interface Props {
  loan: Loan;
  /** Every loan the officer can pick. */
  loans: readonly Loan[];
  onLoan: (loanId: string) => void;
  /** Recorded conversations, calls and sample answers exist for the first loan only. */
  hasRecordings: boolean;
  lang: Lang;
  onLang: (lang: Lang) => void;
  way: Way;
  onWay: (way: Way) => void;
  health: HealthState;
  starting: boolean;
  startError: string | null;
  /** Goes on to her need and the camera before the live check. */
  onContinue: () => void;
  onStory: (story: Story) => void;
}

/** Step one: whose loan, in which language, and how the check is run (R-RUN-11). */
export function SetupScreen(props: Props) {
  const { loan, loans, onLoan, hasRecordings, lang, onLang, way, onWay, health, starting, startError, onContinue, onStory } = props;
  const langGroup = useId();
  const loanGroup = useId();
  const wayGroup = useId();
  // The default way depends on the speech key, so nothing is picked until it is known: the page must not change under a tap.
  const shownWay = health.state === "loading" ? null : way;
  const noVoice = health.state === "ready" && health.health.providers.asr.keyNotSet;

  return (
    <div className="setup-grid">
      <div className="desk">
        <section className="scene">
          <Image className="scene-art" src="/scenes/hear.webp" alt="" fill sizes="(min-width: 900px) 640px, 100vw" preload />
          <h1>She says it back.<br />Then the loan unlocks.</h1>
        </section>
        <fieldset>
          <legend className="field-title">Whose loan</legend>
          <div className="langs">
            {loans.map((option) => (
              <label key={option.id} className="lang">
                <input type="radio" name={loanGroup} value={option.id} checked={loan.id === option.id} onChange={() => onLoan(option.id)} />
                <span className="lang-native" lang="hi">{option.borrowerName}</span>
                <span className="lang-en">{rupees(option.principal)} · {option.cadence === "month" ? "monthly" : "weekly"}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset>
          <legend className="field-title">Her language</legend>
          <div className="langs">
            {LANG_OPTIONS.map((o) => (
              <label key={o.lang} className="lang">
                <input type="radio" name={langGroup} value={o.lang} checked={lang === o.lang} onChange={() => onLang(o.lang)} />
                <span className="lang-native" lang={o.lang}>{o.native}</span>
                <span className="lang-en">{o.english}</span>
              </label>
            ))}
          </div>
        </fieldset>

      </div>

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

        {hasRecordings && (
          <fieldset>
            <legend className="field-title">How she does the check</legend>
            <div className="langs">
              {WAYS.map((option) => (
                <label key={option.way} className="lang">
                  <input type="radio" name={wayGroup} value={option.way} checked={shownWay === option.way} onChange={() => onWay(option.way)} />
                  <span className="way-name">{option.label}</span>
                  <span className="lang-en">{option.hint}</span>
                </label>
              ))}
            </div>
          </fieldset>
        )}

        {shownWay === "voice" && (
          <div className="dock">
            <button type="button" className="key key-wide" onClick={onContinue}>Continue</button>
            <p className="stories-label">
              {noVoice
                ? "Speech recognition key not set. The check still runs: you type her answers."
                : "Next: what she needs, then the camera, then the check."}
            </p>
          </div>
        )}

        {shownWay === "recording" && (
          <ul className="story-list" aria-label="Recorded conversations">
            {STORIES.map((story) => (
              <li key={story.id}>
                <button type="button" className="story pop" onClick={() => onStory(story)} disabled={starting}>
                  <strong>{story.title}</strong>
                  <span>{story.blurb}</span>
                </button>
              </li>
            ))}
          </ul>
        )}

        {shownWay === "call" && (
          <div className="call-ways">
            <CallPanel lang={lang} />
            <SimulatedCall />
          </div>
        )}

        {startError && <p className="alert" role="alert">{startError}</p>}
        <SystemStatus health={health} />
      </div>
    </div>
  );
}
