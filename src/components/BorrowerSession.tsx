"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { FactId, Lang, Verdict } from "@/core/types";
import type { HealthResponse, Prompt, SampleAnswer, SessionResponse, SessionView } from "@/lib/api-types";
import { ApiError, isAsrFailure, isKeyNotSet, postTurn } from "@/client/api";
import type { TurnInput } from "@/client/api";
import { browserRecognitionAvailable, RecognitionDeniedError, startBrowserRecognition } from "@/client/speech";
import type { Listening } from "@/client/speech";
import { usePlayer } from "@/client/usePlayer";
import type { VoiceSource } from "@/client/usePlayer";
import { MicDeniedError, recorderSupported, useRecorder } from "@/client/useRecorder";
import { BlossomProgress } from "./BlossomProgress";
import { FactArt } from "./FactArt";
import { factFace, verdictTone } from "./facts";
import { CheckIcon, EarIcon, ReplayIcon, RetryIcon, SkipIcon } from "./icons";
import { MicButton } from "./MicButton";
import { Miruku } from "./Miruku";
import type { MirukuMood } from "./Miruku";
import { SampleTray } from "./SampleTray";

type InputMode = "recorder" | "browser" | "samples";

const MODE_TEXT: Record<InputMode, string> = {
  recorder: "Listening with server speech recognition",
  browser: "Listening with browser speech recognition (hi-IN)",
  samples: "No microphone path: use sample answers or type",
};

const VOICE_TEXT: Record<VoiceSource, string> = {
  recorded: "recorded line",
  server: "server voice",
  browser: "browser voice",
  caption: "no voice available, captions only",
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

function moodFor(busy: boolean, capturing: boolean, verdict: Verdict | null, done: boolean): MirukuMood {
  if (busy) return "thinking";
  if (capturing) return "listening";
  if (done) return "happy";
  const tone = verdictTone(verdict);
  if (tone === "pass") return "happy";
  if (tone === "retry" || tone === "void") return "tilt";
  return "idle";
}

function currentFactId(view: SessionView): FactId {
  const idx = Math.min(view.factIndex, view.facts.length - 1);
  return view.facts[idx].factId;
}

interface Props {
  initial: SessionResponse;
  health: HealthResponse | null;
  onFinish: (view: SessionView, token: string) => void;
  onExit: () => void;
}

export function BorrowerSession({ initial, health, onFinish, onExit }: Props) {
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
  const [trayOpen, setTrayOpen] = useState(() => initialMode(health) !== "recorder");
  const [listening, setListening] = useState(false);
  const listeningRef = useRef<Listening | null>(null);
  const capturingRef = useRef(false);
  const stageRef = useRef<HTMLDivElement>(null);
  const [turnKey, setTurnKey] = useState(0);

  const player = usePlayer();
  const { play, skip } = player;
  const onLevel = useCallback((level: number) => {
    stageRef.current?.style.setProperty("--level", level.toFixed(3));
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
  const micDisabled = done || busy || player.speaking || mode === "samples";

  const fallBack = useCallback((reason: string) => {
    const next = fallbackMode();
    setMode(next);
    if (next === "samples") setTrayOpen(true);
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
        setTurnKey((k) => k + 1);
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
        if (err instanceof RecognitionDeniedError) {
          setMode("samples");
          setTrayOpen(true);
          setNotice("Browser speech recognition was blocked. Use a sample answer or type.");
        } else {
          setMode("samples");
          setTrayOpen(true);
          setNotice("Browser speech recognition failed. Use a sample answer or type.");
        }
      }
      return;
    }
    const blob = await recorder.stop();
    if (!blob) {
      setNotice("Microphone is ready now. Hold the button while she speaks.");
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

  const mood = moodFor(busy, capturing, lastVerdict, view.status === "passed");
  const showVoid = lastVerdict === "void";

  return (
    <div className="session" ref={stageRef}>
      <header className="session-top">
        <BlossomProgress facts={view.facts} factIndex={view.factIndex} />
      </header>

      <section className="fact-card" aria-label={`Fact: ${face.english}`} key={factId}>
        <FactArt factId={factId} loan={view.loan} />
        <p className="fact-figure">
          <span className="fact-number">{face.figure}</span>
          <span className="fact-note" lang={lang}>
            {face.note}
          </span>
        </p>
      </section>

      <section className="stage" aria-label="Samjha">
        <button
          type="button"
          className="mascot-button"
          onClick={() => skip(prompts)}
          disabled={!player.speaking}
          aria-label="Skip speech"
        >
          <Miruku mood={mood} speaking={player.speaking} />
        </button>
        <p className="caption" lang={lang} aria-live="polite">
          {player.caption ?? " "}
        </p>
        <div className="speech-controls">
          <button
            type="button"
            className="round-btn"
            onClick={() => void play(prompts)}
            disabled={player.speaking || busy || prompts.length === 0}
            aria-label="Replay what Samjha said"
          >
            <ReplayIcon />
          </button>
          {player.speaking && (
            <button type="button" className="round-btn" onClick={() => skip(prompts)} aria-label="Skip speech">
              <SkipIcon />
            </button>
          )}
        </div>
      </section>

      {heard !== null && (
        <section className="heard" data-tone={tone} key={turnKey} aria-live="polite">
          <span className="heard-cue" aria-hidden="true">
            {tone === "pass" ? <CheckIcon /> : <EarIcon />}
          </span>
          <p className="heard-text" lang={lang}>
            सुना: {heard === "" ? "…" : heard}
          </p>
          {showVoid && (
            <p className="void-badge">
              <RetryIcon className="void-icon" />
              <span lang="hi">सिर्फ़ सुनीता जी बोलें</span>
              <span className="void-en">only {BORROWER_EN} should speak</span>
            </p>
          )}
        </section>
      )}

      {done ? (
        <div className="finish">
          <button type="button" className="primary-btn" onClick={() => onFinish(view, tokenRef.current)}>
            Hand back to officer
          </button>
        </div>
      ) : (
        <div className="mic-zone">
          <MicButton
            disabled={micDisabled}
            active={capturing}
            onStart={() => void startCapture()}
            onEnd={() => void endCapture()}
          />
          <p className="mic-hint">
            {mode === "samples" ? "Mic unavailable. Use a sample answer below." : "Hold to talk, or tap once to start and again to stop"}
          </p>
        </div>
      )}

      <aside className="officer-strip" aria-label="Officer notes">
        <p className="officer-title">For the officer</p>
        <p className="officer-fact">
          <strong>{face.english}:</strong> {face.figure}, {face.officer}
        </p>
        {officerNote && <p className="officer-note">{officerNote}</p>}
        {notice && (
          <p className="officer-notice" role="status">
            {notice}
          </p>
        )}
        <p className="officer-meta">
          {MODE_TEXT[mode]}
          {player.source ? `. Voice: ${VOICE_TEXT[player.source]}.` : "."}
        </p>
        {!done && (
          <SampleTray
            factId={factId}
            lang={lang}
            open={trayOpen}
            disabled={busy || player.speaking}
            onToggle={() => setTrayOpen((o) => !o)}
            onSample={(s) => void onSample(s)}
            onText={(text) => void submit({ kind: "text", text })}
          />
        )}
        <button type="button" className="text-btn" onClick={onExit}>
          End session and go back
        </button>
      </aside>
    </div>
  );
}
