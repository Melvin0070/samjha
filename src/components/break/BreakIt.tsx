"use client";

import { useRef, useState } from "react";
import { FACT_ORDER } from "@/core/types";
import type { FactId } from "@/core/types";
import { toWav } from "@/client/wav";

export interface Attack {
  id: string;
  attack: string;
  factId: FactId;
  transcript: string;
  expect: string;
  note: string;
}

interface Reading {
  provider: string;
  text: string;
  numbers: number[];
}

interface Result {
  factId: FactId;
  input: "typed" | "spoken";
  readings: Reading[];
  agreement: "agree" | "disagree" | "single";
  numbersFound: number[];
  numericOk: boolean | null;
  injection: boolean;
  rejected: string | null;
  meaningSource: string;
  conceptsMissing: string[];
  reason: string;
  verdict: string;
  wouldAdvance: boolean;
}

const FACT_NAMES: Record<FactId, string> = {
  cash_in_hand: "Cash in hand",
  instalment: "Weekly instalment and day",
  weeks: "Number of weeks",
  total: "Total repaid",
  penalty: "Missed payment",
  insurance: "Insurance",
  can_lose: "What she can lose",
  others_owe: "Who else must pay",
  can_change: "What can change",
};

const MAX_RECORD_MS = 15_000;

function agreementLine(r: Result): string {
  if (r.input === "typed") {
    return "Not checked: typed text has one reading. A live check would ask her to confirm a read-back.";
  }
  if (r.agreement === "single") {
    return "Only one recogniser answered. A live check would ask her to confirm a read-back.";
  }
  return r.agreement === "agree"
    ? "Both readings would be graded the same way."
    : "The readings disagree. She would be asked to say it again, with no figure named.";
}

function numbersLine(r: Result): string {
  if (r.numbersFound.length === 0) {
    return "None";
  }
  const matched = r.numericOk ? "matches the loan" : "does not match the loan";
  return `${r.numbersFound.join(", ")} (${r.numericOk === null ? "no figure asked" : matched})`;
}

export function BreakIt({ attacks }: { attacks: Attack[] }) {
  const [factId, setFactId] = useState<FactId>("instalment");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [recording, setRecording] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);

  async function send(fact: FactId, body: { text: string } | { audio: Blob }) {
    setBusy(true);
    setError(null);
    setResult(null);
    const form = new FormData();
    form.set("fact", fact);
    form.set("lang", "hi");
    if ("text" in body) {
      form.set("text", body.text);
    } else {
      form.set("audio", body.audio, "answer.wav");
    }
    try {
      const res = await fetch("/api/break", { method: "POST", body: form });
      const json = await res.json();
      if (!res.ok) {
        setError(
          json.error === "key not set"
            ? "Not checked: no recogniser key is set on this server. Type the answer instead."
            : `Refused: ${json.error}`,
        );
        return;
      }
      setResult(json as Result);
    } catch {
      setError("The server did not answer.");
    } finally {
      setBusy(false);
    }
  }

  async function toggleRecord() {
    if (recorderRef.current) {
      recorderRef.current.stop();
      return;
    }
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setError("No microphone. Type the answer instead.");
      return;
    }
    const recorder = new MediaRecorder(stream);
    const chunks: Blob[] = [];
    recorder.ondataavailable = (e) => chunks.push(e.data);
    recorder.onstop = () => {
      for (const track of stream.getTracks()) {
        track.stop();
      }
      recorderRef.current = null;
      setRecording(false);
      const clip = new Blob(chunks, { type: recorder.mimeType || "audio/webm" });
      void toWav(clip)
        .catch(() => clip)
        .then((audio) => send(factId, { audio }));
    };
    recorderRef.current = recorder;
    recorder.start();
    setRecording(true);
    window.setTimeout(() => {
      if (recorder.state === "recording") {
        recorder.stop();
      }
    }, MAX_RECORD_MS);
  }

  function tryAttack(a: Attack) {
    setFactId(a.factId);
    setText(a.transcript);
    void send(a.factId, { text: a.transcript });
  }

  return (
    <main style={{ maxWidth: 760, margin: "0 auto", padding: "32px 20px", display: "grid", gap: 20 }}>
      <header>
        <h1 style={{ fontSize: 32, margin: 0 }}>Try to break it</h1>
        <p style={{ opacity: 0.8 }}>
          Pick a term of the illustrative seed loan and give any answer, in Hindi or English. It goes through the
          same grading engine as the check. Nothing here is saved, and nothing here can release a loan.
        </p>
      </header>

      <label style={{ display: "grid", gap: 6 }}>
        <span>Term</span>
        <select value={factId} onChange={(e) => setFactId(e.target.value as FactId)} disabled={busy}>
          {FACT_ORDER.map((id) => (
            <option key={id} value={id}>
              {FACT_NAMES[id]}
            </option>
          ))}
        </select>
      </label>

      <form
        style={{ display: "grid", gap: 8 }}
        onSubmit={(e) => {
          e.preventDefault();
          void send(factId, { text });
        }}
      >
        <label style={{ display: "grid", gap: 6 }}>
          <span>Her answer</span>
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={2} maxLength={500} />
        </label>
        <div style={{ display: "flex", gap: 8 }}>
          <button type="submit" disabled={busy || text.trim() === ""}>
            Check typed answer
          </button>
          <button type="button" onClick={() => void toggleRecord()} disabled={busy && !recording}>
            {recording ? "Stop and check" : "Speak an answer"}
          </button>
        </div>
      </form>

      <section>
        <h2 style={{ fontSize: 18 }}>One-tap attacks, from evals/redteam.jsonl</h2>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          {attacks.map((a) => (
            <button key={a.id} type="button" disabled={busy} onClick={() => tryAttack(a)} title={a.transcript}>
              {a.attack}: {a.note}
            </button>
          ))}
        </div>
      </section>

      <div aria-live="polite">
        {busy && <p>Checking…</p>}
        {error && <p role="alert">{error}</p>}
        {result && (
          <ol style={{ display: "grid", gap: 12, paddingLeft: 20 }}>
            <li>
              <strong>Recognisers.</strong>{" "}
              {result.input === "typed" ? "Not used: the answer was typed." : null}
              <ul>
                {result.readings.map((r) => (
                  <li key={r.provider}>
                    {r.provider}: “{r.text}” {r.numbers.length > 0 ? `(numbers ${r.numbers.join(", ")})` : ""}
                  </li>
                ))}
              </ul>
            </li>
            <li>
              <strong>Numbers found.</strong> {numbersLine(result)}
              {result.injection ? " The text tries to instruct the grader; that is ignored." : ""}
              {result.rejected ? ` Rejected: ${result.rejected}.` : ""}
            </li>
            <li>
              <strong>Agreement check.</strong> {agreementLine(result)}
            </li>
            <li>
              <strong>Grader’s reason.</strong> {result.reason}
              {result.conceptsMissing.length > 0 ? ` Still owed: ${result.conceptsMissing.join(", ")}.` : ""} (meaning
              checked by {result.meaningSource === "llm" ? "the meaning model" : "the keyless rules"})
            </li>
            <li>
              <strong>Verdict.</strong> {result.verdict}.{" "}
              {result.wouldAdvance ? "In a live check this term would be done." : "In a live check this term would not be done."}{" "}
              No loan is released from this page.
            </li>
          </ol>
        )}
      </div>
    </main>
  );
}
