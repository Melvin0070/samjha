"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ListenMode, Prompt, SampleAnswer, SessionResponse } from "@/lib/api-types";
import type { TurnInput } from "@/client/api";
import { usePlayer } from "@/client/usePlayer";
import { ClipRecorder } from "./clip";
import type { Conversation, Turn } from "./conversation";
import { requestMic } from "./mic-permission";
import { MicTurns, PREROLL_MS } from "./mic-turns";
import type { MicEvent } from "./mic-turns";
import type { LiveFailure } from "./useLiveConversation";
import { useTurns } from "./useTurns";

const MIC_CONSTRAINTS: MediaStreamConstraints = {
  audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
};
/** After this many unanswered questions in a row, hold-to-talk is offered on screen. */
const SILENCES_BEFORE_HINT = 2;
/** A held press shorter than this is a slip of the finger, not an answer. */
const MIN_HELD_MS = 300;
const SILENCE_HINT = "No answer heard. If the room is noisy, tap Hold-to-talk.";

/**
 * The signing check on a live microphone (S3). Samjha speaks only the issued
 * lines the server returns; her answers are cut from the microphone by `Vad`
 * and graded by `/api/turn`, the same as every other answer. No voice model is
 * involved, so `/api/realtime` keeps refusing signing sessions (ADR 0013).
 */
export function useSigningMic(
  initial: SessionResponse,
  onLevel: (level: number) => void,
  onFailure: (reason: LiveFailure) => void,
): Conversation {
  const turns = useTurns(initial);
  const { post, setNotice, busyRef } = turns;
  const player = usePlayer();
  const { play, skip } = player;
  const [mode, setMode] = useState<ListenMode>("open");
  const [hearing, setHearing] = useState(false);

  const micRef = useRef(new MicTurns());
  const recorderRef = useRef<ClipRecorder | null>(null);
  const promptsRef = useRef<Prompt[]>(initial.prompts);
  const activeRef = useRef(initial.view.status === "active");
  const speakingRef = useRef(false);
  const silencesRef = useRef(0);
  const heldFromRef = useRef<number | null>(null);
  /** In hold-to-talk the microphone takes no turns of its own. */
  const holdRef = useRef(false);
  const onLevelRef = useRef(onLevel);
  const onFailureRef = useRef(onFailure);
  useEffect(() => {
    onLevelRef.current = onLevel;
    onFailureRef.current = onFailure;
  }, [onLevel, onFailure]);

  /** Plays issued lines, then starts timing her silence. */
  const speak = useCallback(
    async (prompts: Prompt[]) => {
      speakingRef.current = true;
      await play(prompts);
      speakingRef.current = false;
      if (activeRef.current) {
        micRef.current.listen(performance.now());
      }
    },
    [play],
  );

  const stopSpeaking = useCallback(() => {
    speakingRef.current = false;
    skip(promptsRef.current);
  }, [skip]);

  const answer = useCallback(
    async (input: TurnInput) => {
      const mic = micRef.current;
      mic.paused = true;
      mic.reset();
      setHearing(false);
      const res = await post(input);
      mic.paused = holdRef.current;
      if (!res) {
        mic.listen(performance.now());
        return;
      }
      silencesRef.current = 0;
      promptsRef.current = res.prompts;
      activeRef.current = res.view.status === "active";
      await speak(res.prompts);
    },
    [post, speak],
  );

  const answerClip = useCallback(
    (startMs: number, endMs: number, overSamjha: boolean) => {
      const clip = recorderRef.current?.cut(startMs, endMs);
      if (!clip) {
        micRef.current.listen(performance.now());
        return;
      }
      void answer({ kind: "audio", blob: clip.blob, overSamjha });
    },
    [answer],
  );

  const onEvent = useCallback(
    (event: MicEvent) => {
      if (event.type === "start") {
        setHearing(true);
        if (event.overSamjha) {
          stopSpeaking();
        }
      } else if (event.type === "answer") {
        answerClip(event.startMs, event.endMs, event.overSamjha);
      } else {
        // Only the question is asked again, not the explanation before it.
        silencesRef.current += 1;
        if (silencesRef.current >= SILENCES_BEFORE_HINT) {
          setNotice(SILENCE_HINT);
        }
        const question = promptsRef.current.at(-1);
        void speak(question ? [question] : []);
      }
    },
    [answerClip, setNotice, speak, stopSpeaking],
  );
  const onEventRef = useRef(onEvent);
  useEffect(() => {
    onEventRef.current = onEvent;
  }, [onEvent]);

  useEffect(() => {
    let cancelled = false;
    let stream: MediaStream | null = null;
    const open = async () => {
      try {
        stream = await requestMic(
          () => navigator.mediaDevices.getUserMedia(MIC_CONSTRAINTS),
          () => {
            if (!cancelled) onFailureRef.current("mic");
          },
        );
        if (cancelled) {
          // A late "allow" after the screen moved on: let the microphone go.
          for (const track of stream.getTracks()) track.stop();
          return;
        }
        const recorder = await ClipRecorder.create(
          stream,
          (level) => onLevelRef.current(level),
          (samples, rate, endMs) => {
            if (busyRef.current || !activeRef.current) return;
            for (const event of micRef.current.feed(samples, rate, endMs, speakingRef.current)) {
              onEventRef.current(event);
            }
          },
        );
        if (cancelled) {
          recorder.close();
          for (const track of stream.getTracks()) track.stop();
          return;
        }
        recorderRef.current = recorder;
      } catch {
        if (!cancelled) onFailureRef.current("mic");
        return;
      }
      await speak(initial.prompts);
    };
    void open();
    return () => {
      cancelled = true;
      recorderRef.current?.close();
      recorderRef.current = null;
      for (const track of stream?.getTracks() ?? []) track.stop();
    };
  }, [initial.prompts, speak, busyRef]);

  const switchToHold = useCallback(() => {
    // Same question: nothing is posted, only how her turn is taken changes.
    holdRef.current = true;
    micRef.current.paused = true;
    micRef.current.reset();
    setHearing(false);
    setMode("hold");
    setNotice(null);
  }, [setNotice]);

  const holdStart = useCallback(() => {
    if (busyRef.current || !activeRef.current) return;
    stopSpeaking();
    heldFromRef.current = performance.now();
    setHearing(true);
  }, [busyRef, stopSpeaking]);

  const holdEnd = useCallback(() => {
    const from = heldFromRef.current;
    heldFromRef.current = null;
    setHearing(false);
    if (from === null) return;
    const now = performance.now();
    if (now - from < MIN_HELD_MS) {
      void speak(promptsRef.current.slice(-1));
      return;
    }
    const clip = recorderRef.current?.cut(from - PREROLL_MS, now);
    if (clip) {
      void answer({ kind: "audio", blob: clip.blob });
    }
  }, [answer, speak]);

  const answerWithSample = useCallback(
    (sample: SampleAnswer) => {
      stopSpeaking();
      void answer({ kind: "sample", id: sample.id });
    },
    [answer, stopSpeaking],
  );
  const answerWithText = useCallback(
    (text: string) => {
      stopSpeaking();
      void answer({ kind: "text", text });
    },
    [answer, stopSpeaking],
  );

  const done = turns.view.status !== "active" && !player.speaking;
  let turn: Turn = "her";
  if (done) turn = "done";
  else if (turns.busy) turn = "thinking";
  else if (hearing) turn = "listening";
  else if (player.speaking) turn = "samjha";

  const reconnect = useCallback(() => undefined, []);
  return {
    view: turns.view,
    token: turns.token,
    turn,
    mode,
    channel: "live",
    caption: player.caption,
    heard: turns.heard,
    readings: turns.readings,
    judge: turns.judge,
    lastVerdict: turns.lastVerdict,
    officerNote: turns.officerNote,
    notice: turns.notice,
    dropped: false,
    holdStart,
    holdEnd,
    reconnect,
    answerWithSample,
    answerWithText,
    switchToHold,
  };
}
