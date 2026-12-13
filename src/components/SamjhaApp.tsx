"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { LOANS, SEED_LOAN } from "@/core/loan";
import type { Lang } from "@/core/types";
import type { SessionResponse, SessionView } from "@/lib/api-types";
import { createSession, getHealth, reviseLoan } from "@/client/api";
import { unlockAudio } from "@/client/audio";
import { CaseScreen } from "./cases/CaseScreen";
import { AskScreen } from "./AskScreen";
import { ResultScreen } from "./ResultScreen";
import type { Story } from "@/agent/stories";
import { ConversationScreen } from "./ConversationScreen";
import { CallPanel } from "./call/CallPanel";
import { StoreStatus } from "./compliance/StoreStatus";
import { SimulatedCall } from "./call/SimulatedCall";
import { IdentityCheck } from "./identity/IdentityCheck";
import { SetupScreen } from "./SetupScreen";
import type { HealthState } from "./SetupScreen";

type Stage =
  | { kind: "setup" }
  | { kind: "session"; session: SessionResponse; run: number; story: Story | null }
  | { kind: "result" | "ask" | "cases"; view: SessionView; token: string; story: Story | null };

function OfficerPage({ children }: { children: ReactNode }) {
  return (
    <main className="page">
      <header className="brand">
        <span className="brand-mark" lang="hi">
          समझा
        </span>
        <span className="brand-name">Samjha</span>
        <Link href="/compliance" prefetch={false} className="ml-auto text-sm underline underline-offset-4">Compliance</Link>
      </header>
      {children}
    </main>
  );
}

export function SamjhaApp() {
  const [stage, setStage] = useState<Stage>({ kind: "setup" });
  const [lang, setLang] = useState<Lang>("bho");
  const [loanId, setLoanId] = useState(SEED_LOAN.id);
  const loan = LOANS[loanId] ?? SEED_LOAN;
  const [health, setHealth] = useState<HealthState>({ state: "loading" });
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);
  const [run, setRun] = useState(0);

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

  const onStart = async (story: Story | null) => {
    // Inside the tap, before any await: the first line is played after the session comes back.
    unlockAudio();
    setStarting(true);
    setStartError(null);
    try {
      // The live microphone always runs the signing check (S3); a recording keeps its own flow.
      const session = await createSession(lang, loan.id, story ? story.flow : "signing", !story);
      const next = run + 1;
      setRun(next);
      setStage({ kind: "session", session, run: next, story });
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
          noVoice={health.state === "ready" && health.health.providers.asr.keyNotSet}
          onFinish={(view, token) => setStage({ kind: "result", view, token, story: stage.story })}
          onExit={() => setStage({ kind: "setup" })}
        />
      </main>
    );
  }

  if (stage.kind === "result") {
    return (
      <OfficerPage>
        <ResultScreen
          view={stage.view}
          token={stage.token}
          onRestart={() => setStage({ kind: "setup" })}
          onAsk={() => setStage({ ...stage, kind: "ask" })}
          onRevise={async () => {
            unlockAudio();
            const session = await reviseLoan(stage.token);
            const next = run + 1;
            setRun(next);
            setStage({ kind: "session", session, run: next, story: stage.story });
          }}
        />
      </OfficerPage>
    );
  }

  if (stage.kind === "cases") {
    return (
      <OfficerPage>
        <CaseScreen token={stage.token} lang={stage.view.lang}
          noVoice={health.state === "ready" && health.health.providers.asr.keyNotSet}
          onBack={() => setStage({ ...stage, kind: "ask" })} />
      </OfficerPage>
    );
  }

  if (stage.kind === "ask") {
    return (
      <OfficerPage>
        <button type="button" className="key key-small key-quiet mb-4" onClick={() => setStage({ ...stage, kind: "cases" })}>
          Report an extra charge
        </button>
        <AskScreen
          view={stage.view}
          token={stage.token}
          onBack={() => setStage({ ...stage, kind: "result" })}
        />
      </OfficerPage>
    );
  }

  return (
    <OfficerPage>
      <StoreStatus health={health} />
      <SetupScreen
        loan={loan}
        loans={Object.values(LOANS)}
        onLoan={setLoanId}
        hasRecordings={loan.id === SEED_LOAN.id}
        lang={lang}
        onLang={setLang}
        health={health}
        starting={starting}
        startError={startError}
        onStart={(story) => void onStart(story)}
      />
      <SimulatedCall />
      <IdentityCheck lang={lang} />
      <CallPanel lang={lang} />
    </OfficerPage>
  );
}
