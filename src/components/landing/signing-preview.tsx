"use client";

import { useRef, useState } from "react";
import styles from "./landing.module.css";

const PROMPT = "/audio/bho/ask.cash_in_hand.mp3";
const TERM_COUNT = 6;

export function SigningPreview({ principal, cash, fee, insurance }: { principal: string; cash: string; fee: string; insurance: string }) {
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [audioError, setAudioError] = useState(false);
  const audio = useRef<HTMLAudioElement>(null);
  const steps = [
    { label: "First answer", speaker: "Sunita", reply: `${principal}.`, result: "Clarify the deductions" },
    { label: "Explain", speaker: "Samjha", reply: `Take out the ${fee} fee and ${insurance} for insurance. How much will you receive?`, result: "Ask again" },
    { label: "Say it back", speaker: "Sunita", reply: `I’ll get ${cash} in hand.`, result: "Cash in hand passed" },
  ];
  const current = steps[step];
  const passed = step === steps.length - 1 ? 1 : 0;

  async function toggleAudio() {
    const player = audio.current;
    if (!player) return;
    if (!player.paused) {
      player.pause();
      return;
    }
    setAudioError(false);
    try {
      await player.play();
    } catch {
      setAudioError(true);
    }
  }

  return (
    <div className={styles.preview}>
      <div className={styles.previewHeader}><strong><span className={styles.signal} aria-hidden="true" /> Signing check</strong><span>Illustrative demo</span></div>
      <div className={styles.stepControl} role="group" aria-label="Signing steps">
        {steps.map(({ label }, i) => <button key={label} type="button" aria-pressed={step === i} onClick={() => setStep(i)}><span>0{i + 1}</span>{label}</button>)}
      </div>
      <div className={styles.previewGrid} aria-live="polite">
        <div key={step} className={styles.exchange}>
          <p className={styles.label}>Cash in hand</p>
          <h3>How much will you receive in hand?</h3>
          <div className={styles.reply}><span>{current.speaker}</span><q>{current.reply}</q></div>
          <p className={styles.outcome}>{current.result}</p>
        </div>
        <div className={styles.release}>
          <p className={styles.label}>Release status</p><h3>{passed} of {TERM_COUNT} terms passed</h3>
          <progress max={TERM_COUNT} value={passed} aria-label="Terms passed" />
          <p className={styles.locked}>Release locked</p>
        </div>
      </div>
      <div className={styles.audioRow}>
        <audio ref={audio} src={PROMPT} preload="none" onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => setPlaying(false)} />
        <button type="button" onClick={() => void toggleAudio()}><span aria-hidden="true">{playing ? "Ⅱ" : "▶"}</span> {playing ? "Pause Bhojpuri question" : "Play Bhojpuri question"}</button>
        <small role="status">{audioError ? "Audio unavailable. Read the question above." : "Example exchange translated into English."}</small>
      </div>
    </div>
  );
}
