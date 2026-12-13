"use client";

import Image from "next/image";
import { useCallback, useEffect, useState } from "react";
import type { NeedQuestions } from "@/app/api/need/route";
import { getNeedQuestions, isKeyNotSet, postNeed } from "@/client/api";
import { unlockAudio } from "@/client/audio";
import { useAnswerMic } from "@/client/useAnswerMic";
import { usePlayer } from "@/client/usePlayer";
import { asksAmount, SEED_NEED } from "@/core/need";
import type { NeedQuestion } from "@/core/need";
import type { Lang, Loan, StatedNeed } from "@/core/types";
import { rupees } from "../facts";

const LABEL: Record<NeedQuestion, string> = {
  purpose: "What it is for",
  amount: "How much she needs",
  user: "Who will use it",
  repayer: "Who will repay it",
};

const MIC_LABEL = { idle: "Speak her answer", opening: "Opening microphone…", recording: "Stop and send" };

const EMPTY: StatedNeed = { purpose: "", amount: null, user: "", repayer: "" };

type Phase = { kind: "choose" } | { kind: "asking"; index: number } | { kind: "kept" };

interface Props {
  loan: Loan;
  lang: Lang;
  /** An example application exists for the first loan only. */
  hasExample: boolean;
  noVoice: boolean;
  need: StatedNeed | null;
  onNeed: (need: StatedNeed | null) => void;
  onNext: () => void;
  onBack: () => void;
}

/**
 * Her application, before the signing check (R-NEED-8): four open questions, kept in her words and
 * never graded. It can be skipped, and then no amount question is asked at signing.
 */
export function NeedStep({ loan, lang, hasExample, noVoice, need, onNeed, onNext, onBack }: Props) {
  const { play, skip } = usePlayer();
  const [phase, setPhase] = useState<Phase>(need ? { kind: "kept" } : { kind: "choose" });
  const [asked, setAsked] = useState<NeedQuestions | null>(null);
  const [draft, setDraft] = useState<StatedNeed>(EMPTY);
  const [heard, setHeard] = useState<string | null>(null);
  const [typed, setTyped] = useState("");
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    getNeedQuestions(lang, loan.id, controller.signal)
      .then(setAsked)
      .catch(() => {
        if (!controller.signal.aborted) setNotice("The questions did not load. You can go on without them.");
      });
    return () => controller.abort();
  }, [lang, loan.id]);

  const current = phase.kind === "asking" ? asked?.questions[phase.index] : undefined;

  const submit = useCallback(
    async (answer: string | Blob) => {
      if (!current || !asked) return;
      setSending(true);
      setNotice(null);
      try {
        const result = await postNeed(lang, current.question, answer);
        if (result.heard === "") {
          setNotice("Nothing was heard. Ask her again.");
          return;
        }
        setHeard(result.heard);
        setTyped("");
        setDraft((kept) => ({ ...kept, [current.question]: current.question === "amount" ? result.amount : result.heard }));
        if (result.again) {
          setNotice("The amount was not clear. Ask her again, or go on without a figure.");
          void play([asked.amountAgain]);
        }
      } catch (err) {
        setNotice(isKeyNotSet(err, "asr") ? "Speech key not set. Type her answer." : "That answer did not go through. Try again.");
      } finally {
        setSending(false);
      }
    },
    [asked, current, lang, play],
  );

  const mic = useAnswerMic(submit, setNotice);

  const ask = (index: number) => {
    const next = asked?.questions[index];
    if (!next) return;
    unlockAudio();
    setPhase({ kind: "asking", index });
    setHeard(null);
    setNotice(null);
    void play([next.prompt]);
  };

  const onward = () => {
    if (phase.kind !== "asking" || !asked) return;
    if (phase.index + 1 < asked.questions.length) {
      ask(phase.index + 1);
      return;
    }
    skip([]);
    onNeed(draft);
    setPhase({ kind: "kept" });
  };

  const restart = () => {
    onNeed(null);
    setDraft(EMPTY);
    setNotice(null);
    setPhase({ kind: "choose" });
  };

  const busy = sending || mic.phase !== "idle";

  return (
    <div className="step-grid">
      <section className="scene">
        <Image className="scene-art" src="/scenes/field.webp" alt="" fill sizes="(min-width: 900px) 520px, 100vw" />
        <h1>First, what does she need?</h1>
      </section>

      <div className="desk">
        {phase.kind === "choose" && (
          <>
            <p className="muted">
              Four open questions from her application. Her answers are kept in her own words. None is right or wrong, and none
              blocks the loan.
            </p>
            <ol className="need-list">
              {(Object.keys(LABEL) as NeedQuestion[]).map((question) => <li key={question}>{LABEL[question]}</li>)}
            </ol>
            <div className="dock">
              <button type="button" className="key key-wide" disabled={!asked} onClick={() => ask(0)}>Ask her now</button>
              {hasExample && (
                <button type="button" className="key key-quiet key-wide" onClick={() => {
                  onNeed(SEED_NEED);
                  setPhase({ kind: "kept" });
                }}>
                  Use the example application
                </button>
              )}
              {notice && <p className="release-note" data-ok="no" role="status">{notice}</p>}
              <button type="button" className="link-btn" onClick={onNext}>Skip, there is no application</button>
              <button type="button" className="link-btn" onClick={onBack}>Back to the loan</button>
            </div>
          </>
        )}

        {phase.kind === "asking" && current && (
          <>
            <section className="pop need-ask" aria-live="polite">
              <p className="stories-label">Question {phase.index + 1} of {asked?.questions.length}</p>
              <h2 lang={lang}>{current.prompt.text}</h2>
              <p className="muted">{current.textEn}</p>
              <button type="button" className="link-btn" disabled={busy} onClick={() => void play([current.prompt])}>Hear it again</button>
              {heard !== null && (
                <p className="heard need-heard" lang={lang}>
                  {heard}
                  {current.question === "amount" && draft.amount !== null && <strong>{rupees(draft.amount)}</strong>}
                </p>
              )}
            </section>
            {notice && <p className="alert" data-tone="info" role="status">{notice}</p>}
            {!noVoice && (
              <button type="button" className="key key-voice key-wide" disabled={sending || mic.phase === "opening"} aria-pressed={mic.phase === "recording"}
                onClick={() => {
                  if (mic.phase === "recording") mic.stop();
                  else {
                    skip([]);
                    setNotice(null);
                    void mic.start();
                  }
                }}>
                {sending ? "Listening back…" : MIC_LABEL[mic.phase]}
              </button>
            )}
            <form className="type-row" onSubmit={(event) => {
              event.preventDefault();
              skip([]);
              if (!busy && typed.trim()) void submit(typed);
            }}>
              <input className="type-input" aria-label="Type her answer" placeholder={noVoice ? "Type her answer" : "Or type her answer"} lang={lang} value={typed}
                disabled={busy} maxLength={300} autoComplete="off" onChange={(event) => setTyped(event.target.value)} />
              <button type="submit" className="key key-quiet key-small" disabled={busy || typed.trim() === ""}>Keep</button>
            </form>
            <div className="dock">
              <button type="button" className="key key-wide" disabled={busy || heard === null} onClick={onward}>
                {phase.index + 1 === asked?.questions.length ? "Finish" : "Next question"}
              </button>
              <button type="button" className="link-btn" disabled={busy} onClick={restart}>Stop asking</button>
            </div>
          </>
        )}

        {phase.kind === "kept" && need && (
          <>
            <section className="pop need-kept" aria-labelledby="kept-h">
              <h2 id="kept-h" className="section-title">In her words</h2>
              <dl>
                <div><dt>{LABEL.purpose}</dt><dd lang={lang}>{need.purpose || "Not answered"}</dd></div>
                <div><dt>{LABEL.amount}</dt><dd>{need.amount === null ? "Not clear" : rupees(need.amount)}</dd></div>
                <div><dt>{LABEL.user}</dt><dd lang={lang}>{need.user || "Not answered"}</dd></div>
                <div><dt>{LABEL.repayer}</dt><dd lang={lang}>{need.repayer || "Not answered"}</dd></div>
              </dl>
            </section>
            {need.amount !== null && asksAmount(loan, need) && (
              <p className="alert" data-tone="info">
                The loan is larger than she asked for. Samjha will ask which she wants: {rupees(need.amount)} or {rupees(loan.principal)}.
              </p>
            )}
            <div className="dock">
              <button type="button" className="key key-wide" onClick={onNext}>Continue to the camera</button>
              <button type="button" className="link-btn" onClick={restart}>Clear and ask again</button>
              <button type="button" className="link-btn" onClick={onBack}>Back to the loan</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
