"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { AnswerMic } from "@/agent/answer-mic";
import type { NeedHeard, NeedQuestions } from "@/app/api/need/route";
import { getNeedQuestions, isKeyNotSet, postNeed } from "@/client/api";
import { unlockAudio } from "@/client/audio";
import { usePlayer } from "@/client/usePlayer";
import { asksAmount, SEED_NEED } from "@/core/need";
import type { NeedQuestion } from "@/core/need";
import type { Lang, Loan, StatedNeed } from "@/core/types";
import { rupees } from "../facts";
import { runNeed, SHOW_HEARD_MS } from "./need-run";
import type { NeedStage, WaitReason } from "./need-run";

const LABEL: Record<NeedQuestion, string> = {
  purpose: "What it is for",
  amount: "How much she needs",
  user: "Who will use it",
  repayer: "Who will repay it",
};

const TALK_LABEL: Record<NeedStage, string> = {
  opening: "Opening microphone…",
  speaking: "Answer now",
  listening: "Listening. Tap when she has finished",
  checking: "Listening back…",
  heard: "Say it again",
  waiting: "Speak her answer",
};

const WAIT_NOTICE: Record<WaitReason, string | null> = {
  by_hand: null,
  no_mic: "Microphone not available. Type her answer instead.",
  silence: "Nothing was heard. Tap to speak her answer, or type it.",
  unclear: "The amount was not clear. Ask her again, or go on without a figure.",
};

function pause(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const id = window.setTimeout(resolve, ms);
    signal.addEventListener("abort", () => {
      window.clearTimeout(id);
      resolve();
    }, { once: true });
  });
}

function failure(err: unknown): string {
  return isKeyNotSet(err, "asr") ? "Speech key not set. Type her answer." : "That answer did not go through. Try again.";
}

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
 * never graded. They run by themselves (R-NEED-10). The step can be skipped, and then no amount question
 * is asked at signing.
 */
export function NeedStep({ loan, lang, hasExample, noVoice, need, onNeed, onNext, onBack }: Props) {
  const { play, skip } = usePlayer();
  const [phase, setPhase] = useState<Phase>(need ? { kind: "kept" } : { kind: "choose" });
  const [asked, setAsked] = useState<NeedQuestions | null>(null);
  const [draft, setDraft] = useState<StatedNeed>(EMPTY);
  const [heard, setHeard] = useState<string | null>(null);
  const [typed, setTyped] = useState("");
  const [stage, setStage] = useState<NeedStage>("waiting");
  const [byHand, setByHand] = useState(noVoice);
  const [notice, setNotice] = useState<string | null>(null);
  const [mic] = useState(() => new AnswerMic());
  const runRef = useRef<AbortController | null>(null);
  /** The same answers as `draft`, for a run that outlives the render it started in. */
  const draftRef = useRef<StatedNeed>(EMPTY);

  useEffect(
    () => () => {
      runRef.current?.abort();
      mic.close();
    },
    [mic],
  );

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

  const keep = (question: NeedQuestion, result: NeedHeard) => {
    draftRef.current = { ...draftRef.current, [question]: question === "amount" ? result.amount : result.heard };
    setDraft(draftRef.current);
    setHeard(result.heard);
    setTyped("");
  };

  /** Stops whatever is being said, heard or waited for. */
  const halt = () => {
    runRef.current?.abort();
    skip([]);
    mic.close();
    setStage("waiting");
  };

  const finish = () => {
    halt();
    onNeed(draftRef.current);
    setPhase({ kind: "kept" });
  };

  const run = async (index: number, hand: boolean, tapped = false) => {
    if (!asked) return;
    runRef.current?.abort();
    skip([]);
    const controller = new AbortController();
    runRef.current = controller;
    const { signal } = controller;
    setByHand(hand);
    setNotice(null);
    setStage("opening");
    if (!tapped) setHeard(null);
    setPhase({ kind: "asking", index });
    try {
      await runNeed(asked, { index, byHand: hand, tapped }, {
        play: (line) => play([line]),
        openMic: () => mic.open(),
        closeMic: () => mic.close(),
        listen: async (held) => ({ clip: await mic.listen(held) }),
        send: (question, answer) => postNeed(lang, question, answer),
        pause: (ms) => pause(ms, signal),
        onStage: (next, at) => {
          setStage(next);
          setPhase({ kind: "asking", index: at });
          if (next === "speaking" && at !== index) setHeard(null);
        },
        onHeard: keep,
        onWait: (reason) => setNotice(WAIT_NOTICE[reason]),
        onDone: finish,
      }, signal);
    } catch (err) {
      if (signal.aborted) return;
      mic.close();
      setStage("waiting");
      setNotice(failure(err));
    }
  };

  const onward = (from: number) => {
    if (asked && from + 1 < asked.questions.length) void run(from + 1, byHand);
    else finish();
  };

  const submitTyped = async (index: number, question: NeedQuestion) => {
    halt();
    const controller = new AbortController();
    runRef.current = controller;
    setStage("checking");
    setNotice(null);
    try {
      const result = await postNeed(lang, question, typed);
      if (controller.signal.aborted) return;
      if (result.heard !== "") keep(question, result);
      if (result.again) {
        setStage("waiting");
        setNotice(WAIT_NOTICE[result.heard === "" ? "silence" : "unclear"]);
        if (result.heard !== "" && asked) void play([asked.amountAgain]);
        return;
      }
      setStage("heard");
      await pause(SHOW_HEARD_MS, controller.signal);
      if (!controller.signal.aborted) onward(index);
    } catch (err) {
      if (controller.signal.aborted) return;
      setStage("waiting");
      setNotice(failure(err));
    }
  };

  const onTalk = (index: number) => {
    if (stage === "speaking" && !byHand) skip([]);
    else if (stage === "listening") mic.finish();
    else void run(index, stage === "heard" ? byHand : true, true);
  };

  const restart = () => {
    halt();
    onNeed(null);
    draftRef.current = EMPTY;
    setDraft(EMPTY);
    setNotice(null);
    setPhase({ kind: "choose" });
  };

  const busy = stage === "checking";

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
              <button type="button" className="key key-wide" disabled={!asked} onClick={() => {
                unlockAudio();
                void run(0, noVoice);
              }}>Ask her now</button>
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
              <button type="button" className="link-btn" disabled={busy} onClick={() => void run(phase.index, byHand)}>Hear it again</button>
              {heard !== null && (
                <p className="heard need-heard" lang={lang}>
                  {heard}
                  {current.question === "amount" && draft.amount !== null && <strong>{rupees(draft.amount)}</strong>}
                </p>
              )}
            </section>
            {notice && <p className="alert" data-tone="info" role="status">{notice}</p>}
            {!noVoice && (
              <>
                <button type="button" className="key key-voice key-wide" disabled={busy || stage === "opening"}
                  aria-pressed={stage === "listening"} onClick={() => onTalk(phase.index)}>
                  {TALK_LABEL[stage]}
                </button>
                {!byHand && stage !== "waiting" && (
                  <button type="button" className="link-btn" disabled={busy} onClick={() => {
                    halt();
                    setByHand(true);
                  }}>
                    Noisy room? Tap to speak instead
                  </button>
                )}
              </>
            )}
            <form className="type-row" onSubmit={(event) => {
              event.preventDefault();
              if (!busy && typed.trim()) void submitTyped(phase.index, current.question);
            }}>
              <input className="type-input" aria-label="Type her answer" placeholder={noVoice ? "Type her answer" : "Or type her answer"} lang={lang} value={typed}
                disabled={busy} maxLength={300} autoComplete="off" onChange={(event) => {
                  // She must not be asked again, or the question move on, while the officer types.
                  if (stage !== "waiting") halt();
                  setTyped(event.target.value);
                }} />
              <button type="submit" className="key key-quiet key-small" disabled={busy || typed.trim() === ""}>Keep</button>
            </form>
            <div className="dock">
              <button type="button" className="key key-wide" disabled={busy || heard === null} onClick={() => onward(phase.index)}>
                {phase.index + 1 === asked?.questions.length ? "Finish" : "Next question"}
              </button>
              <button type="button" className="link-btn" onClick={restart}>Stop asking</button>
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
