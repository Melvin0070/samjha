"use client";

import { useState } from "react";
import type { Review } from "@/app/api/_lib/case-followup";
import type { CaseSummary } from "@/app/api/_lib/cases";
import type { FinishedRecord } from "@/app/api/_lib/record";
import { unlockAudio } from "@/client/audio";
import { usePlayer } from "@/client/usePlayer";
import type { Prompt } from "@/lib/api-types";
import styles from "../compliance/compliance.module.css";

interface Props {
  record: FinishedRecord;
  cases: CaseSummary[];
  onInteract: () => void;
}
interface Started {
  receipt: string;
  questions: Prompt[];
}

const TIMEOUT_MS = 20_000;
const DECISIONS = { upheld: "Upheld", not_upheld: "Not upheld" };
const PRIVATE_STEPS = {
  privacy: "Privacy could not be confirmed",
  still_wants: "Loan choice could not be confirmed",
  no_extra_fee: "Extra-payment question needs review",
  household_total: "Household total could not be confirmed",
};

export function FollowupPanel({ record, cases, onInteract }: Props) {
  const [code, setCode] = useState("");
  const [review, setReview] = useState<Review | null>(null);
  const [started, setStarted] = useState<Started | null>(null);
  const [privateRequested, setPrivateRequested] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const { play, skip, speaking } = usePlayer();

  async function submit(action: string, fields: Record<string, unknown> = {}) {
    onInteract();
    setBusy(true);
    setNotice("");
    try {
      const response = await fetch("/api/cases/followup", {
        method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + code.trim() },
        body: JSON.stringify({ recordId: record.id, action, ...fields }),
        cache: "no-store", redirect: "error", signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      const body = await response.json();
      if (!response.ok) {
        setNotice(body.error ?? "Follow-up unavailable.");
        return;
      }
      if (action === "review") setReview(body);
      if (action === "start") setStarted(body);
      if (action === "complete" && review) {
        setReview({ ...review, checkBack: body.checkBack });
        setStarted(null);
      }
      if (action === "decide" && review) {
        setReview({ ...review, decisions: [...review.decisions, body.decision] });
      }
      if (action === "notify") setNotice("Carrier accepted the request. Playback on the test phone is unverified.");
      if (action === "private-start") setNotice("Carrier accepted the private check call. Refresh to see the sealed result.");
    } catch {
      setNotice("Request unconfirmed. Reopen the operator view to check the record.");
    } finally {
      setBusy(false);
    }
  }

  const saved = review?.checkBack;
  const privateCheck = review?.privateCheck;
  return (
    <section className={styles.editor} onFocus={onInteract} aria-label="Demo follow-up">
      <h3>Demo follow-up</h3>
      {!review && <form className="stack" onSubmit={(event) => {
        event.preventDefault();
        void submit("review");
      }}>
        <label>Operator code
          <input type="password" value={code} onChange={(event) => setCode(event.target.value)} autoComplete="off" required />
        </label>
        <button className="key key-small" disabled={busy || !code.trim()}>Open operator view</button>
      </form>}
      {review && <>
        <button type="button" className="link-btn" disabled={busy} onClick={() => {
          skip([]);
          setReview(null);
          setStarted(null);
          setNotice("");
          setCode("");
        }}>Close operator view</button>
        {cases.map(({ ref, amount }) => {
          const savedDecision = review.decisions.find((entry) => entry.ref === ref);
          return <div key={ref} className="stack-item">
            <strong>Case {ref} · ₹{amount} reported</strong>
            {savedDecision && <p>Sealed decision · {DECISIONS[savedDecision.decision]}</p>}
            {savedDecision && review.canNotify && <button className="key key-small" type="button" disabled={busy}
              onClick={() => void submit("notify", { ref })}>Ring the test phone with this decision</button>}
            {!savedDecision && <form className={styles.actions} onSubmit={(event) => {
              event.preventDefault();
              const decision = new FormData(event.currentTarget).get("decision");
              void submit("decide", { ref, decision });
            }}>
              <label>Human decision
                <select className="input" name="decision" defaultValue="" required>
                  <option value="" disabled>Choose a decision</option>
                  <option value="upheld">Upheld</option><option value="not_upheld">Not upheld</option>
                </select>
              </label>
              <button className="key key-small" disabled={busy}>Seal decision</button>
            </form>}
          </div>;
        })}
        {(review.canStartPrivateCheck || privateCheck || privateRequested) && <>
          <h3>Private test-phone check</h3>
          {privateCheck?.result === "confirmed" && <p>Sealed private check confirmed.</p>}
          {privateCheck?.result === "referred" && <p>Sealed referral {privateCheck.ref} · Non-sales desk · {PRIVATE_STEPS[privateCheck.step]}</p>}
          {review.canStartPrivateCheck && !privateRequested && <button type="button" className="key key-small" disabled={busy}
            onClick={() => {
              setPrivateRequested(true);
              void submit("private-start");
            }}>Ring the designated test phone for a private check</button>}
          <button type="button" className="link-btn" disabled={busy} onClick={() => void submit("review")}>Refresh private check result</button>
        </>}
        {record.outcome === "passed" && <>
          <h3>Manual 30-day check-back</h3>
          <p className={styles.meta}>The operator plays or reads each question and transcribes the reply. This does not place a call.</p>
          {saved && <p>Sealed operator report · Took loan — {saved.loan}{saved.insurance && " · Chose insurance — " + saved.insurance}</p>}
          {!saved && !started && <button type="button" disabled={busy} className="key key-small" onClick={() => void submit("start")}>Start check-back</button>}
          {started && <form className="stack" onSubmit={(event) => {
            event.preventDefault();
            void submit("complete", { ...Object.fromEntries(new FormData(event.currentTarget)), receipt: started.receipt });
          }}>
            {started.questions.map((question, index) => <div key={question.text} className="stack-item">
              <p lang={question.lang}>{question.text}</p>
              <button type="button" disabled={busy || speaking} className="ask-example" onClick={() => {
                unlockAudio();
                void play([question]);
              }}>Play question</button>
              <label>{index === 0 ? "Was the loan taken?" : "Did she choose the insurance?"}
                <input name={index === 0 ? "loan" : "insurance"} autoComplete="off" required maxLength={100} placeholder="Type her reply" />
              </label>
            </div>)}
            <button className="key key-small" disabled={busy || speaking}>Seal replies</button>
          </form>}
        </>}
      </>}
      <p role="status">{notice}</p>
    </section>
  );
}
