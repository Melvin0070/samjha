"use client";

import { useEffect, useRef, useState } from "react";
import { ClipRecorder } from "@/agent/clip";
import type { CaseResponse } from "@/app/api/_lib/case-lines";
import { unlockAudio } from "@/client/audio";
import { usePlayer } from "@/client/usePlayer";
import type { Lang } from "@/core/types";

const MAX_CLIP_MS = 20_000;
const EXAMPLE: Record<Lang, string> = {
  hi: "एजेंट पाँच सौ रुपये ज़्यादा माँग रहा है।",
  bho: "एजेंट पाँच सौ रुपइया बेसी माँगत बा।",
  mai: "एजेंट पाँच सय टाका बेसी माँगैत अछि।",
};

type Draft = Extract<CaseResponse, { status: "draft" }>;
type Receipt = Extract<CaseResponse, { status: "filed" }>;
type Phase = "idle" | "opening" | "recording" | "sending";

interface Props {
  token: string;
  lang: Lang;
  noVoice: boolean;
  onBack: () => void;
}

export function CaseScreen({ token, lang, noVoice, onBack }: Props) {
  const { play, speaking, source } = usePlayer();
  const [phase, setPhase] = useState<Phase>("idle");
  const [text, setText] = useState("");
  const [notice, setNotice] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const mounted = useRef(true);
  const mic = useRef<{ stop: (send: boolean) => void } | null>(null);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      mic.current?.stop(false);
    };
  }, []);

  async function submit(reply: string | Blob) {
    unlockAudio();
    setNotice("");
    setPhase("sending");
    const form = new FormData();
    form.set("token", token);
    if (draft) form.set("draftId", draft.draftId);
    if (typeof reply === "string") form.set("text", reply);
    else form.set("audio", reply, "report.wav");
    try {
      const response = await fetch("/api/cases", { method: "POST", body: form });
      if (response.status === 409) {
        setDraft(null);
        setNotice("This draft expired or closed. Please report the extra charge again.");
        return;
      }
      if (!response.ok) {
        const error = await response.json();
        setNotice(error.layer === "asr" ? "Speech was unavailable. Please type instead." : "Could not verify the record. Try again.");
        return;
      }
      const result = await response.json() as CaseResponse;
      if (!mounted.current || result.status === "history") return;
      if (result.status === "draft") setDraft(result);
      if (result.status === "filed") setReceipt(result);
      if (result.status === "cancelled" || result.status === "filed") setDraft(null);
      if (result.status === "cancelled" || result.status === "unclear") setNotice(result.prompt.text);
      setText("");
      void play([result.prompt]);
    } catch {
      setNotice("No receipt received. Retry here to check the same request.");
    } finally {
      setPhase("idle");
    }
  }

  async function startMic() {
    unlockAudio();
    setNotice("");
    setPhase("opening");
    let stream: MediaStream | undefined;
    const release = () => {
      for (const track of stream?.getTracks() ?? []) track.stop();
    };
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!mounted.current) return release();
      const recorder = await ClipRecorder.create(stream, () => {});
      const start = performance.now();
      const timer = window.setTimeout(() => mic.current?.stop(true), MAX_CLIP_MS);
      mic.current = {
        stop(send) {
          window.clearTimeout(timer);
          mic.current = null;
          recorder.close();
          release();
          if (!send) return;
          const clip = recorder.cut(start, performance.now());
          if (clip) void submit(clip.blob);
          else {
            setNotice("No audio captured. Try again, or type your answer.");
            setPhase("idle");
          }
        },
      };
      if (!mounted.current) return mic.current.stop(false);
      setPhase("recording");
    } catch {
      release();
      setPhase("idle");
      setNotice("Microphone unavailable. Please type your answer.");
    }
  }

  const busy = phase !== "idle" || speaking;
  const line = receipt ?? draft;
  const micLabel = { idle: draft ? "Speak your answer" : "Speak your report", opening: "Opening microphone…", recording: "Stop and send", sending: "Checking…" };
  return (
    <div className="result-grid">
      <div className="result-main">
        <header className="verdict">
          <div className="verdict-card">
          <h1>Report an extra charge</h1>
          <p>Demo only. This queue takes no real calls and sends nothing to a lender. Leave out names and phone numbers.</p>
          </div>
        </header>
        <section aria-live="polite" className="stack">
          {line && <>
            <h2 className="section-title">{receipt ? "Demo receipt" : "Check the amount"} · ₹{line.status === "draft" ? line.amount : line.case.amount}</h2>
            <p lang={lang}>{line.prompt.text}</p>
            <button className="ask-example" type="button" disabled={busy} onClick={() => void play([line.prompt])}>Hear again</button>
            {source === "caption" && <p className="muted">Voice unavailable. The message is shown above.</p>}
          </>}
          {receipt && <p>Reference {receipt.case.ref} · Grievance desk · Due {new Date(receipt.case.dueBy).toLocaleDateString("en-IN", { dateStyle: "long", timeZone: "Asia/Kolkata" })}</p>}
          {notice && <p className="release-note">{notice}</p>}
        </section>
        <button type="button" className="link-btn" onClick={onBack} disabled={phase === "sending"}>Back to Ask Samjha</button>
      </div>
      {!receipt && <section className="result-side">
        <div>
          <h2 className="section-title">{draft ? "File this complaint? Say or type yes or no." : "Tell us how much extra was requested."}</h2>
          {noVoice ? <p className="muted">Speech recognition is off. Type below.</p> :
            <button type="button" className="key key-voice key-wide" disabled={busy && phase !== "recording"} aria-pressed={phase === "recording"}
              onClick={() => phase === "recording" ? mic.current?.stop(true) : void startMic()}>
              {micLabel[phase]}
            </button>}
          <form className="ask-typed" onSubmit={(event) => {
            event.preventDefault();
            if (!busy && text.trim()) void submit(text);
          }}>
            <label htmlFor="case-reply">{draft ? "Your answer" : "Your report"}</label>
            <input id="case-reply" value={text} disabled={busy} maxLength={300} autoComplete="off" onChange={(event) => setText(event.target.value)} />
            <button className="key key-small" type="submit" disabled={busy || !text.trim()}>{draft ? "Send answer" : "Read back"}</button>
          </form>
        </div>
        {!draft && <div className="stack">
          <h2 className="section-title">Try the ₹500 example</h2>
          <button type="button" className="ask-example" lang={lang} disabled={busy} onClick={() => void submit(EXAMPLE[lang])}>{EXAMPLE[lang]}</button>
        </div>}
      </section>}
    </div>
  );
}
