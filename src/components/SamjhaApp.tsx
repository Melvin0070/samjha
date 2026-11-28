"use client";

import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { SEED_LOAN } from "@/core/loan";
import type { Lang } from "@/core/types";
import type { SessionResponse, SessionView } from "@/lib/api-types";
import { createSession, getHealth } from "@/client/api";
import { BorrowerSession } from "./BorrowerSession";
import { OfficerSetup } from "./OfficerSetup";
import type { HealthState } from "./OfficerSetup";
import { PetalDrift } from "./Petals";
import { ResultView } from "./ResultView";

type Stage =
  | { kind: "setup" }
  | { kind: "session"; session: SessionResponse; run: number }
  | { kind: "result"; view: SessionView; token: string };

export function SamjhaApp() {
  const [stage, setStage] = useState<Stage>({ kind: "setup" });
  const [lang, setLang] = useState<Lang>("bho");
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

  const onStart = async () => {
    setStarting(true);
    setStartError(null);
    try {
      const session = await createSession(lang);
      const next = run + 1;
      setRun(next);
      setStage({ kind: "session", session, run: next });
    } catch (err) {
      const detail = err instanceof Error ? err.message : "unknown error";
      setStartError(`Could not start the session (${detail}). Check that the server is running, then try again.`);
    } finally {
      setStarting(false);
    }
  };

  let content: ReactNode;
  if (stage.kind === "session") {
    content = (
      <BorrowerSession
        key={stage.run}
        initial={stage.session}
        health={health.state === "ready" ? health.health : null}
        onFinish={(view, token) => setStage({ kind: "result", view, token })}
        onExit={() => setStage({ kind: "setup" })}
      />
    );
  } else if (stage.kind === "result") {
    content = <ResultView view={stage.view} token={stage.token} onRestart={() => setStage({ kind: "setup" })} />;
  } else {
    content = (
      <OfficerSetup
        loan={SEED_LOAN}
        lang={lang}
        onLang={setLang}
        health={health}
        starting={starting}
        startError={startError}
        onStart={() => void onStart()}
      />
    );
  }

  return (
    <>
      <PetalDrift />
      <main className="shell" data-stage={stage.kind}>
        {content}
      </main>
      <footer className="foot">
        <p>
          Made by team Miruku. Miruku is Japanese for milk.
        </p>
      </footer>
    </>
  );
}
