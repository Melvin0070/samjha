"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { FactId, FactProgress, Lang, Verdict } from "@/core/types";
import type { HealthResponse, Prompt, SampleAnswer, SessionResponse, SessionView } from "@/lib/api-types";
import { ApiError, isAsrFailure, isKeyNotSet, postTurn } from "@/client/api";
import type { TurnInput } from "@/client/api";
import { browserRecognitionAvailable, RecognitionDeniedError, startBrowserRecognition } from "@/client/speech";
import type { Listening } from "@/client/speech";
import { usePlayer } from "@/client/usePlayer";
import type { VoiceSource } from "@/client/usePlayer";
import { MicDeniedError, recorderSupported, useRecorder } from "@/client/useRecorder";
import { FactPicture } from "./FactPicture";
import { factFace, verdictTone } from "./facts";
import { CheckIcon, OfficerIcon, ReplayIcon, SkipIcon } from "./icons";
import { OfficerPanel } from "./OfficerPanel";
import { TalkKey } from "./TalkKey";
import type { TalkState } from "./TalkKey";

type InputMode = "recorder" | "browser" | "samples";
type Turn = "samjha" | "her" | "listening" | "thinking" | "done";

const MODE_TEXT: Record<InputMode, string> = {
  recorder: "Listening with server speech recognition.",
  browser: "Listening with browser speech recognition (hi-IN).",
  samples: "No microphone path: use sample answers or type.",
};

const VOICE_TEXT: Record<VoiceSource, string> = {
  recorded: "recorded line",
  server: "server voice",
  browser: "browser voice",
  caption: "no voice available, captions only",
};

const TALK_STATE: Record<Turn, TalkState> = {
  samjha: "wait",
  her: "ready",
  listening: "listening",
  thinking: "thinking",
  done: "wait",
};

const BORROWER_EN = "Sunita ji";
const MAX_RECORDING_MS = 28_000;

function fallbackMode(): InputMode {
  return browserRecognitionAvailable() ? "browser" : "samples";
}

function initialMode(health: HealthResponse | null): InputMode {
  if (health?.providers.asr.keyNotSet || !recorderSupported()) return fallbackMode();
  return "recorder";
}

function currentFactId(view: SessionView): FactId {
  const idx = Math.min(view.factIndex, view.facts.length - 1);
  return view.facts[idx].factId;
}

function turnOf(done: boolean, busy: boolean, capturing: boolean, speaking: boolean): Turn {
  if (done) return "done";
  if (busy) return "thinking";
  if (capturing) return "listening";
  return speaking ? "samjha" : "her";
}

function beadState(fact: FactProgress, isCurrent: boolean): string {
  if (fact.status !== "pending") return fact.status;
  return isCurrent ? "current" : "pending";
}

function Beads({ view, done }: { view: SessionView; done: boolean }) {
  const passed = view.facts.filter((f) => f.status === "passed").length;
  return (
    <ol className="beads" aria-label={`${passed} of ${view.facts.length} terms said back`}>
      {view.facts.map((f, i) => {
        const state = beadState(f, !done && i === view.factIndex);
        return <li key={f.factId} className="bead" data-state={state} />;
      })}
    </ol>
  );
}

interface Props {
  initial: SessionResponse;
  health: HealthResponse | null;
  onFinish: (view: SessionView, token: string) => void;
  onExit: () => void;
}

export function SessionScreen({ initial, health, onFinish, onExit }: Props) {
  const lang: Lang = initial.view.lang;
  const tokenRef = useRef(initial.token);
  const [view, setView] = useState(initial.view);
  const [prompts, setPrompts] = useState<Prompt[]>(initial.prompts);
  const [lastVerdict, setLastVerdict] = useState<Verdict | null>(initial.lastVerdict);
  const [heard, setHeard] = useState<string | null>(null);
  const [officerNote, setOfficerNote] = useState<string | null>(initial.officerNote);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<InputMode>(() => initialMode(health));
  const [panelOpen, setPanelOpen] = useState(false);
  const [listening, setListening] = useState(false);
  const listeningRef = useRef<Listening | null>(null);
  const capturingRef = useRef(false);
  const rootRef = useRef<HTMLDivElement>(null);

  const player = usePlayer();
  const { play, skip } = player;
  const onLevel = useCallback((level: number) => {
    rootRef.current?.style.setProperty("--level", level.toFixed(3));
  }, []);
  const recorder = useRecorder({ onLevel });

  useEffect(() => {
    void play(initial.prompts);
  }, [play, initial.prompts]);

  const done = view.status !== "active";
  const capturing = recorder.recording || listening;
  const factId = currentFactId(view);
  const face = factFace(factId, view.loan);
  const tone = verdictTone(lastVerdict);
  const turn = turnOf(done, busy, capturing, player.speaking);
  const closePanel = useCallback(() => setPanelOpen(false), []);

  const fallBack = useCallback((reason: string) => {
    setMode(fallbackMode());
    setNotice(reason);
  }, []);

  const submit = useCallback(
    async (input: TurnInput) => {
      setBusy(true);
      setNotice(null);
      try {
        const res = await postTurn(tokenRef.current, input);
        tokenRef.current = res.token;
        setView(res.view);
        setPrompts(res.prompts);
        setLastVerdict(res.lastVerdict);
        setHeard(res.heard);
        setOfficerNote(res.officerNote);
        void play(res.prompts);
      } catch (err) {
        if (input.kind === "audio" && isKeyNotSet(err, "asr")) {
          fallBack("Server speech key not set. Switched to the fallback; ask her to answer again.");
        } else if (input.kind === "audio" && isAsrFailure(err)) {
          fallBack("Server speech recognition failed. Switched to the fallback; ask her to answer again.");
        } else if (err instanceof ApiError) {
          setNotice(`Samjha could not grade that answer (${err.message}). Try again.`);
        } else {
          setNotice("Could not reach Samjha. Check the connection and try again.");
        }
      } finally {
        setBusy(false);
      }
    },
    [play, fallBack],
  );

  const startCapture = useCallback(async () => {
    if (capturingRef.current) return;
    capturingRef.current = true;
    if (mode === "browser") {
      try {
        listeningRef.current = startBrowserRecognition();
        setListening(true);
      } catch {
        capturingRef.current = false;
        fallBack("Browser speech recognition could not start. Use a sample answer or type.");
      }
      return;
    }
    try {
      await recorder.start();
    } catch (err) {
      capturingRef.current = false;
      const reason =
        err instanceof MicDeniedError
          ? "Microphone is blocked or missing. Switched to the fallback."
          : "Microphone could not start. Switched to the fallback.";
      fallBack(reason);
    }
  }, [mode, recorder, fallBack]);

  const endCaptureRef = useRef<() => void>(() => undefined);
  useEffect(() => {
    if (!recorder.recording) return;
    // Server speech-to-text takes clips under 30 s; end a forgotten hold before that.
    const timer = setTimeout(() => endCaptureRef.current(), MAX_RECORDING_MS);
    return () => clearTimeout(timer);
  }, [recorder.recording]);

  const endCapture = useCallback(async () => {
    if (!capturingRef.current) return;
    capturingRef.current = false;
    if (mode === "browser") {
      const session = listeningRef.current;
      listeningRef.current = null;
      setListening(false);
      if (!session) return;
      try {
        const text = await session.finish();
        await submit({ kind: "text", text });
      } catch (err) {
        setMode("samples");
        const cause = err instanceof RecognitionDeniedError ? "was blocked" : "failed";
        setNotice(`Browser speech recognition ${cause}. Use a sample answer or type.`);
      }
      return;
    }
    const blob = await recorder.stop();
    if (!blob) {
      setNotice("Microphone is ready now. Hold the key while she speaks.");
      return;
    }
    await submit({ kind: "audio", blob });
  }, [mode, recorder, submit]);
  useEffect(() => {
    endCaptureRef.current = () => void endCapture();
  }, [endCapture]);

  useEffect(() => () => listeningRef.current?.cancel(), []);

  const onSample = useCallback(
    async (sample: SampleAnswer) => {
      setBusy(true);
      if (sample.audioUrl) {
        await new Promise<void>((resolve) => {
          const audio = new Audio(sample.audioUrl ?? undefined);
          audio.onended = () => resolve();
          audio.onerror = () => resolve();
          audio.play().catch(() => resolve());
        });
      }
      await submit({ kind: "sample", id: sample.id });
    },
    [submit],
  );

  const voice = player.source ? ` Voice: ${VOICE_TEXT[player.source]}.` : "";
  const attention = officerNote ?? notice;

  let action = (
    <TalkKey
      state={TALK_STATE[turn]}
      disabled={turn !== "her"}
      onStart={() => void startCapture()}
      onEnd={() => void endCapture()}
    />
  );
  if (done) {
    action = (
      <button type="button" className="key key-wide" onClick={() => onFinish(view, tokenRef.current)}>
        Hand back to officer
      </button>
    );
  } else if (mode === "samples") {
    action = (
      <>
        <button type="button" className="key key-wide phone-only" disabled={busy} onClick={() => setPanelOpen(true)}>
          Answer with a sample
        </button>
        <p className="talk-hint">Microphone unavailable</p>
      </>
    );
  }

  return (
    <div className="session" data-turn={turn} ref={rootRef}>
      <div className="phone">
        <header className="talk">
          <div className="phone-top">
            <Beads view={view} done={done} />
            <button type="button" className="key key-quiet key-small phone-only" onClick={() => setPanelOpen(true)}>
              <OfficerIcon />
              Officer
            </button>
          </div>
          {attention && (
            <p className="alert phone-only" data-tone={officerNote ? undefined : "info"} role="status">
              {attention}
            </p>
          )}
        </header>

        <section className="fact panel" data-fact={factId} aria-label={`${face.english}: ${face.figure}`} key={factId}>
          <FactPicture factId={factId} />
          <p className="fact-figure">
            <span className="fact-number figure">{face.figure}</span>
            <span className="fact-note" lang={lang}>
              {face.note}
            </span>
          </p>
        </section>

        <section className="talk" aria-label="Samjha">
          <div className="voice">
            <span className="bars" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
            <p className="caption" lang={lang} aria-live="polite">
              {player.caption ?? " "}
            </p>
            {player.speaking ? (
              <button type="button" className="key key-quiet key-square" onClick={() => skip(prompts)} aria-label="Skip to the question">
                <SkipIcon />
              </button>
            ) : (
              <button
                type="button"
                className="key key-quiet key-square"
                onClick={() => void play(prompts)}
                disabled={busy || capturing || prompts.length === 0}
                aria-label="Hear it again"
              >
                <ReplayIcon />
              </button>
            )}
          </div>
          {heard !== null && (
            <div className="heard" data-tone={tone} aria-live="polite">
              {tone === "pass" && <CheckIcon />}
              <p className="heard-text" lang={lang}>
                सुना: {heard === "" ? "…" : heard}
              </p>
              {lastVerdict === "void" && (
                <p className="heard-void">
                  <span lang="hi">सिर्फ़ सुनीता जी बोलें</span> (only {BORROWER_EN} should speak)
                </p>
              )}
            </div>
          )}
        </section>

        <div className="talk">
          {action}
        </div>
      </div>

      <OfficerPanel
        open={panelOpen}
        onClose={closePanel}
        factId={factId}
        face={face}
        lang={lang}
        done={done}
        disabled={busy || player.speaking || capturing}
        officerNote={officerNote}
        notice={notice}
        meta={`${MODE_TEXT[mode]}${voice}`}
        micAvailable={mode !== "samples"}
        onSample={(s) => void onSample(s)}
        onText={(text) => void submit({ kind: "text", text })}
        onExit={onExit}
      />
    </div>
  );
}
