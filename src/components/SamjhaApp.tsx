"use client";

import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { LOANS, SEED_LOAN } from "@/core/loan";
import type { Lang, StatedNeed } from "@/core/types";
import type { ReleaseResponse, SessionResponse, SessionView } from "@/lib/api-types";
import type { Story } from "@/agent/stories";
import { createSession, getHealth, reviseLoan } from "@/client/api";
import { unlockAudio } from "@/client/audio";
import { takeIdentity } from "@/identity/handoff";
import { AppHeader } from "./AppHeader";
import { AskScreen } from "./AskScreen";
import { CaseScreen } from "./cases/CaseScreen";
import { ConversationScreen } from "./ConversationScreen";
import { AfterNav } from "./flow/AfterNav";
import type { AfterView } from "./flow/AfterNav";
import { CameraStep } from "./flow/CameraStep";
import { FlowSteps } from "./flow/FlowSteps";
import { NeedStep } from "./flow/NeedStep";
import { wayFor } from "./flow/steps";
import type { FlowStep, Way } from "./flow/steps";
import { ResultScreen } from "./ResultScreen";
import { SetupScreen } from "./SetupScreen";
import type { HealthState } from "./SetupScreen";

type Stage =
  | { kind: "setup" }
  | { kind: "need" }
  | { kind: "camera" }
  | { kind: "session"; session: SessionResponse; run: number; story: Story | null }
  | { kind: AfterView; view: SessionView; token: string; story: Story | null };

const STEP_OF: Record<Exclude<Stage["kind"], "session">, FlowStep> = {
  setup: "loan",
  need: "need",
  camera: "camera",
  result: "release",
  ask: "release",
  cases: "release",
};

export function SamjhaApp() {
  const [stage, setStage] = useState<Stage>({ kind: "setup" });
  const [lang, setLang] = useState<Lang>("bho");
  const [loanId, setLoanId] = useState(SEED_LOAN.id);
  const [chosenWay, setChosenWay] = useState<Way | null>(null);
  const [need, setNeed] = useState<StatedNeed | null>(null);
  /** Kept above the result, so a look at Ask Samjha does not offer the release a second time. */
  const [released, setReleased] = useState<ReleaseResponse | null>(null);
  const [health, setHealth] = useState<HealthState>({ state: "loading" });
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);
  const [run, setRun] = useState(0);
  const loan = LOANS[loanId] ?? SEED_LOAN;
  const seedLoan = loan.id === SEED_LOAN.id;
  const noVoice = health.state === "ready" && health.health.providers.asr.keyNotSet;
  const way = wayFor(chosenWay, seedLoan, !noVoice);

  useEffect(() => {
    const controller = new AbortController();
    getHealth(controller.signal)
      .then((h) => setHealth({ state: "ready", health: h }))
      .catch(() => {
        if (!controller.signal.aborted) setHealth({ state: "error" });
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [stage.kind]);

  /** Back to the first step. Nothing said or shown by one borrower carries over to the next. */
  const reset = () => {
    takeIdentity();
    setNeed(null);
    setReleased(null);
    setStartError(null);
    setStage({ kind: "setup" });
  };

  const openSession = (session: SessionResponse, story: Story | null) => {
    const next = run + 1;
    setRun(next);
    setReleased(null);
    setStage({ kind: "session", session, run: next, story });
  };

  const onStart = async (story: Story | null) => {
    // Inside the tap, before any await: the first line is played after the session comes back.
    unlockAudio();
    setStarting(true);
    setStartError(null);
    try {
      // The live microphone always runs the signing check (S3); a recording keeps its own flow.
      openSession(await createSession(lang, loan.id, story ? story.flow : "signing", !story, story ? null : need), story);
    } catch (err) {
      const detail = err instanceof Error ? err.message : "unknown error";
      setStartError(`The check did not start (${detail}). Make sure the server is running, then try again.`);
    } finally {
      setStarting(false);
    }
  };

  if (stage.kind === "session") {
    return (
      <main>
        <ConversationScreen
          key={stage.run}
          initial={stage.session}
          story={stage.story}
          need={need}
          noVoice={noVoice}
          onFinish={(view, token) => setStage({ kind: "result", view, token, story: stage.story })}
          onExit={reset}
        />
      </main>
    );
  }

  let screen: ReactNode;
  if (stage.kind === "setup") {
    screen = (
      <SetupScreen
        loan={loan}
        loans={Object.values(LOANS)}
        onLoan={(id) => {
          setLoanId(id);
          setNeed(null);
        }}
        hasRecordings={seedLoan}
        lang={lang}
        onLang={setLang}
        way={way}
        onWay={setChosenWay}
        health={health}
        starting={starting}
        startError={startError}
        onContinue={() => setStage({ kind: "need" })}
        onStory={(story) => void onStart(story)}
      />
    );
  } else if (stage.kind === "need") {
    screen = (
      <NeedStep
        loan={loan}
        lang={lang}
        hasExample={seedLoan}
        noVoice={noVoice}
        need={need}
        onNeed={setNeed}
        onNext={() => {
          takeIdentity();
          setStartError(null);
          setStage({ kind: "camera" });
        }}
        onBack={() => setStage({ kind: "setup" })}
      />
    );
  } else if (stage.kind === "camera") {
    screen = (
      <CameraStep
        lang={lang}
        noVoice={noVoice}
        starting={starting}
        startError={startError}
        onStart={() => void onStart(null)}
        onBack={() => {
          takeIdentity();
          setStage({ kind: "need" });
        }}
      />
    );
  } else {
    const { kind, view, token, story } = stage;
    screen = (
      <>
        <AfterNav current={kind} onGo={(next) => setStage({ ...stage, kind: next })} />
        {kind === "result" && (
          <ResultScreen
            view={view}
            token={token}
            need={story ? null : need}
            released={released}
            onReleased={setReleased}
            onGo={(next) => setStage({ ...stage, kind: next })}
            onRestart={reset}
            onRevise={async () => {
              unlockAudio();
              openSession(await reviseLoan(token), story);
            }}
          />
        )}
        {kind === "ask" && <AskScreen view={view} token={token} />}
        {kind === "cases" && <CaseScreen token={token} lang={view.lang} noVoice={noVoice} />}
      </>
    );
  }

  const after = stage.kind === "result" || stage.kind === "ask" || stage.kind === "cases";
  return (
    <main className="page">
      <AppHeader current="check" />
      <FlowSteps way={after && stage.story ? "recording" : way} current={STEP_OF[stage.kind]} done={released?.released === true} />
      {screen}
    </main>
  );
}
