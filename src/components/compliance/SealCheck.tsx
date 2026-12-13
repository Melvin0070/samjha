"use client";

import { useState } from "react";
import type { FinishedRecord } from "@/app/api/_lib/record";
import type { IdentityCase } from "@/core/types";
import { CheckIcon, CrossIcon, LockIcon } from "@/components/icons";
import { langLabel } from "@/components/facts";
import { changeWord, insurance, outcomes, sealResult } from "./display";
import styles from "./compliance.module.css";

const MAX_TEXT = 500;
const VERIFY_WAIT_MS = 8_000;
const SEAL_PREVIEW = 10;
const original = { title: "Original seal verified", tone: "pass" };
const cameraResult: Record<IdentityCase, string> = {
  live: "Liveness signals detected",
  doubtful: "Liveness result unclear",
  refused: "Camera refused",
  no_camera: "No camera available",
  model_failed: "Camera check unavailable",
};

export function SealCheck({ record, onInteract }: { record: FinishedRecord; onInteract: () => void }) {
  const { ledger } = record;
  const firstVerdict = ledger.findIndex((turn) => turn.verdict !== null);
  const [index, setIndex] = useState(Math.max(0, firstVerdict));
  const [text, setText] = useState(ledger[index].textEn);
  const [result, setResult] = useState(original);
  const [busy, setBusy] = useState(false);
  const source = ledger[index].textEn;

  function selectTurn(next: number) {
    onInteract();
    setIndex(next);
    setText(ledger[next].textEn);
    setResult(original);
  }

  async function verify(copy: string) {
    onInteract();
    setText(copy);
    setBusy(true);
    try {
      const response = await fetch("/api/compliance/verify", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id: record.id, turn: index, text: copy }),
        signal: AbortSignal.timeout(VERIFY_WAIT_MS),
      });
      if (!response.ok) throw new Error("Cannot verify copy");
      const answer = await response.json();
      setResult({ title: sealResult(answer), tone: answer.valid ? "pass" : "broken" });
    } catch {
      setResult({ title: "Could not check the seal. Try again.", tone: "pending" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={`pop ${styles.seal}`} aria-label="Check a copy of the record">
      <div className={`panel ${styles.stamp}`} data-tone={result.tone} role="status">
        {result.tone === "pass" && <CheckIcon />}
        {result.tone === "broken" && <CrossIcon />}
        {result.tone === "pending" && <LockIcon />}
        {busy ? "Checking seal…" : result.title}
      </div>
      <div className={styles.editor}>
        <div className={styles.line}>
          <strong>{record.branch} · {outcomes[record.outcome]}</strong>
          <span className="tag">{record.seeded ? "Seeded demo" : "Demo"}</span>
        </div>
        <p className={styles.meta}>
          {record.channel === "phone" ? "Phone" : "App"} · {langLabel(record.lang)} · {ledger.length} turns
          {record.insurance && <> · Insurance {insurance[record.insurance].toLowerCase()}</>}
        </p>
        <p className={styles.meta}>
          {record.identity ? cameraResult[record.identity.case] : "No camera step recorded"} · Face not matched
          {record.identity?.next === "person" && <> · Branch review requested</>}
        </p>
        <label htmlFor="turn">Original turn</label>
        <select id="turn" disabled={busy} value={index} onChange={(event) => selectTurn(Number(event.target.value))}>
          {ledger.map((turn, number) => (
            <option value={number} key={turn.seq}>{number + 1}. {turn.textEn}</option>
          ))}
        </select>
        <label htmlFor="turn-copy">Edit a copy</label>
        <input
          id="turn-copy" value={text} disabled={busy} maxLength={MAX_TEXT} autoComplete="off"
          onChange={(event) => {
            onInteract();
            setText(event.target.value);
            setResult({ title: "Copy ready to check", tone: "pending" });
          }}
        />
        <div className={styles.actions}>
          <button className="key key-small" disabled={busy} onClick={() => verify(changeWord(source))}>Change one word</button>
          <button className="key key-small key-quiet" disabled={busy || !text.trim()} onClick={() => verify(text)}>Check seal</button>
          <button className="link-btn" disabled={busy} onClick={() => selectTurn(index)}>Reset copy</button>
        </div>
        <p className={styles.meta}>The original stays sealed. Only the copy changes.</p>
        <details>
          <summary>Stored seal · {record.seal.slice(0, SEAL_PREVIEW)}…</summary>
          <code>{record.seal}</code>
        </details>
      </div>
    </section>
  );
}
