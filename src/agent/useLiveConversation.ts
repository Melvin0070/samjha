"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ListenMode, Prompt, SampleAnswer, SessionResponse } from "@/lib/api-types";
import type { TurnInput } from "@/client/api";
import { usePlayer } from "@/client/usePlayer";
import { ANSWER_GRACE_MS, continuesAnswer, decideAnswer, heardOverRecording } from "./answer";
import { ClipRecorder } from "./clip";
import type { Conversation, Turn } from "./conversation";
import { linesToInstructions } from "@/core/voice-rules";
import { captionOf } from "./lines";
import { RealtimeVoice, VoiceKeyNotSetError } from "./realtime";
import { SpeechWatch } from "./speech-watch";
import type { VoiceHandlers } from "./realtime";
import { useTurns } from "./useTurns";

/** The model reports speech a little after it began; the clip reaches back at least this far. */
const PREROLL_MS = 700;
/** R-FAIL-2: silence after a question gets the question again, twice at most. */
const SILENCE_NUDGE_MS = 12_000;
const MAX_NUDGES = 2;
const MIC_CONSTRAINTS: MediaStreamConstraints = {
  audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
};

export type LiveFailure = "mic" | "key" | "connection";

interface Live {
  stream: MediaStream;
  recorder: ClipRecorder;
  voice: RealtimeVoice;
}

function failureOf(err: unknown): LiveFailure {
  if (err instanceof VoiceKeyNotSetError) {
    return "key";
  }
  const name = err instanceof DOMException ? err.name : "";
  const micNames = ["NotAllowedError", "SecurityError", "NotFoundError", "NotReadableError"];
  return micNames.includes(name) ? "mic" : "connection";
}

function setMicEnabled(stream: MediaStream, enabled: boolean): void {
  for (const track of stream.getAudioTracks()) {
    track.enabled = enabled;
  }
}

/**
 * The live conversation: an open microphone, a voice model that speaks the
 * server's lines, and her answer audio cut out and sent to /api/turn for the
 * verdict. Calls `onFailure` when the live voice cannot start at all.
 */
export function useLiveConversation(
  initial: SessionResponse,
  onLevel: (level: number) => void,
  onFailure: (reason: LiveFailure) => void,
): Conversation {
  const turns = useTurns(initial);
  const { post, setNotice, busyRef, tokenRef, adoptToken } = turns;
  const player = usePlayer();
  const { play, skip } = player;

  const liveRef = useRef<Live | null>(null);
  const promptsRef = useRef<Prompt[]>(initial.prompts);
  const [watch] = useState(() => new SpeechWatch());
  const interruptedRef = useRef(false);
  const lang = initial.view.lang;
  const modeRef = useRef<ListenMode>(initial.mode);
  /** When her turn was reported (open) or the key went down (hold). */
  const speechStartRef = useRef<number | null>(null);
  /** When Samjha last went quiet; null while she is speaking. */
  const quietSinceRef = useRef<number | null>(null);
  /** `quietSinceRef` as it stood when her turn began; null when she interrupted. */
  const answerFloorRef = useRef<number | null>(null);
  const speakingRef = useRef(false);
  /** A checked recording is playing in place of, or instead of, the model's voice. */
  const recordingRef = useRef(false);
  /** When the checked recording now playing began; null when none is. */
  const recordingSinceRef = useRef<number | null>(null);
  /** The lines the voice was last asked to say, played from the recordings if it refuses. */
  const lastSaidRef = useRef<Prompt[]>(initial.prompts);
  /** Her answer paused here and is held for ANSWER_GRACE_MS in case she goes on. */
  const pausedAtRef = useRef<number | null>(null);
  const graceTimerRef = useRef<number | null>(null);
  const finishRef = useRef<() => void>(() => undefined);
  /** She is speaking right now, whether or not that speech is being taken as an answer. */
  const herSpeakingRef = useRef(false);
  /** Lines that arrived while she was still speaking; said when she stops rather than over her. */
  const heldLinesRef = useRef<Prompt[] | null>(null);
  const activeRef = useRef(initial.view.status === "active");
  const nudgesRef = useRef(0);
  const onFailureRef = useRef(onFailure);
  const onLevelRef = useRef(onLevel);

  const [connected, setConnected] = useState(false);
  const [dropped, setDropped] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [listening, setListening] = useState(false);
  const [caption, setCaption] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    onFailureRef.current = onFailure;
    onLevelRef.current = onLevel;
  }, [onFailure, onLevel]);

  const applyMode = useCallback((mode: ListenMode) => {
    if (mode === modeRef.current) {
      return;
    }
    // Recorded even with no live voice, so a reconnect comes up in the right mode.
    modeRef.current = mode;
    // Turn detection is switched with the mode, so a "she is speaking" seen under the old one may
    // never be closed by speech_stopped; left set, it would hold the next fact's lines forever.
    herSpeakingRef.current = false;
    heldLinesRef.current = null;
    const live = liveRef.current;
    if (!live) {
      return;
    }
    live.voice.setMode(mode);
    setMicEnabled(live.stream, mode === "open");
  }, []);

  const clearGrace = useCallback(() => {
    if (graceTimerRef.current !== null) {
      window.clearTimeout(graceTimerRef.current);
      graceTimerRef.current = null;
    }
    pausedAtRef.current = null;
  }, []);

  const sayLines = useCallback(
    (prompts: Prompt[]) => {
      const live = liveRef.current;
      if (live) {
        lastSaidRef.current = prompts;
        watch.expect(prompts);
        live.voice.say(linesToInstructions(prompts, lang));
      } else {
        void play(prompts);
      }
    },
    [lang, play, watch],
  );

  const speak = useCallback(
    (res: SessionResponse) => {
      promptsRef.current = res.prompts;
      nudgesRef.current = 0;
      setCaption(captionOf(res.prompts));
      // Once the check is over nothing more is heard, so a sound in the room cannot cut the
      // closing lines (R-VOICE-6) or the branch-review line (R-FAIL-6).
      applyMode(res.view.status === "active" ? res.mode : "hold");
      if (res.prompts.length === 0) {
        return;
      }
      if (herSpeakingRef.current && modeRef.current === "open" && liveRef.current) {
        // She went on speaking while her answer was being checked: wait for her, do not talk over her.
        heldLinesRef.current = res.prompts;
        return;
      }
      sayLines(res.prompts);
    },
    [applyMode, sayLines],
  );

  const submit = useCallback(
    async (input: TurnInput) => {
      const res = await post(input);
      if (res) {
        speak(res);
      }
    },
    [post, speak],
  );

  const stopSamjha = useCallback(() => {
    if (speakingRef.current) {
      watch.clear();
      liveRef.current?.voice.stopSpeaking();
    }
    skip(promptsRef.current);
  }, [skip, watch]);

  const finishAnswer = useCallback(() => {
    clearGrace();
    const start = speechStartRef.current;
    speechStartRef.current = null;
    setListening(false);
    const live = liveRef.current;
    if (start === null || !live) {
      return;
    }
    const interrupted = interruptedRef.current;
    interruptedRef.current = false;
    const end = performance.now();
    const from =
      modeRef.current === "open" ? live.recorder.answerStart(start, PREROLL_MS, answerFloorRef.current) : start;
    const clip = live.recorder.cut(from, end);
    const decision = decideAnswer(end - start, clip !== null, interrupted);
    if (decision === "say-again") {
      sayLines(promptsRef.current);
    } else if (decision === "submit" && clip) {
      void submit({ kind: "audio", blob: clip.blob, overSamjha: interrupted });
    }
  }, [clearGrace, sayLines, submit]);

  // R-GUARD-5..7: the checked recording replaces speech that cannot stand.
  const replaceSpeech = useCallback(
    (fault: string, lines: Prompt[]) => {
      liveRef.current?.voice.stopSpeaking();
      setNotice(`Voice stopped: it ${fault}.`);
      void play(lines);
    },
    [play, setNotice],
  );

  // The voice connection outlives renders, so its handlers read the latest callbacks from here.
  const handlersRef = useRef<VoiceHandlers | null>(null);
  useEffect(() => {
    finishRef.current = finishAnswer;
    handlersRef.current = {
      onSpeechStart: () => {
        herSpeakingRef.current = true;
        const now = performance.now();
        if (graceTimerRef.current !== null) {
          if (continuesAnswer(pausedAtRef.current, now)) {
            // The same answer goes on: it is cut later, still from its first start.
            clearGrace();
            return;
          }
          finishAnswer();
        }
        // Once the check is over, a sound in the room must not cut the closing lines (R-VOICE-6).
        if (busyRef.current || modeRef.current === "hold" || !activeRef.current) {
          return;
        }
        const recording = recordingRef.current;
        if (!heardOverRecording(recording ? recordingSinceRef.current : null, now)) {
          return;
        }
        speechStartRef.current = now;
        // Echo cancellation may not cover the page's own recordings, so a clip that reached back
        // past this moment could carry the figure the recording was saying (R-VOICE-9).
        answerFloorRef.current = recording ? now : quietSinceRef.current;
        interruptedRef.current = speakingRef.current || recording;
        stopSamjha();
        setListening(true);
      },
      onSpeechStop: () => {
        herSpeakingRef.current = false;
        const held = heldLinesRef.current;
        heldLinesRef.current = null;
        if (held) {
          speechStartRef.current = null;
          setListening(false);
          sayLines(held);
        } else if (modeRef.current === "open" && speechStartRef.current !== null) {
          clearGrace();
          pausedAtRef.current = performance.now();
          graceTimerRef.current = window.setTimeout(() => finishRef.current(), ANSWER_GRACE_MS);
        }
      },
      onSpeaking: (value) => {
        speakingRef.current = value;
        setSpeaking(value);
      },
      onSpeakingText: (soFar) => {
        // R-GUARD-7: the transcript runs ahead of the audio, so this usually lands before she hears it.
        const fault = watch.heardSoFar(soFar);
        if (fault) {
          replaceSpeech(fault.reason, fault.lines);
        }
      },
      onSpoken: (transcript) => {
        const fault = watch.heardAll(transcript);
        if (fault) {
          replaceSpeech(fault.reason, fault.lines);
        }
      },
      onStoppedByServer: () => {
        // R-GUARD-8: the server cut speech this browser did not fault; the checked lines replace it.
        watch.clear();
        // Stopped here too, so the model's voice cannot run on underneath the recording.
        liveRef.current?.voice.stopSpeaking();
        setNotice("Voice stopped by the server's check.");
        void play(promptsRef.current);
      },
      onSayFailed: () => {
        // Refused while another response was still active: that one is stopped so the two do not overlap.
        watch.clear();
        liveRef.current?.voice.stopSpeaking();
        void play(lastSaidRef.current);
      },
      onDropped: () => {
        // Nothing more can be said or heard on this connection: lines go to the recordings, and
        // no state that depended on its events may stay set. Closed too, as one that recovers on
        // its own would otherwise keep relaying speech events over the recordings.
        liveRef.current?.voice.close();
        liveRef.current = null;
        watch.clear();
        speakingRef.current = false;
        herSpeakingRef.current = false;
        heldLinesRef.current = null;
        speechStartRef.current = null;
        clearGrace();
        setSpeaking(false);
        setListening(false);
        setDropped(true);
        setConnected(false);
      },
    };
  }, [busyRef, clearGrace, finishAnswer, play, replaceSpeech, sayLines, setNotice, stopSamjha, watch]);

  useEffect(() => clearGrace, [clearGrace]);

  useEffect(() => {
    let cancelled = false;
    let opened: Partial<Live> = {};
    const close = () => {
      opened.voice?.close();
      opened.recorder?.close();
      for (const track of opened.stream?.getTracks() ?? []) {
        track.stop();
      }
      opened = {};
    };
    const relay: VoiceHandlers = {
      onSpeechStart: () => handlersRef.current?.onSpeechStart(),
      onSpeechStop: () => handlersRef.current?.onSpeechStop(),
      onSpeaking: (value) => handlersRef.current?.onSpeaking(value),
      onSpeakingText: (soFar) => handlersRef.current?.onSpeakingText(soFar),
      onSpoken: (transcript) => handlersRef.current?.onSpoken(transcript),
      onStoppedByServer: () => handlersRef.current?.onStoppedByServer(),
      onSayFailed: () => handlersRef.current?.onSayFailed(),
      onDropped: () => handlersRef.current?.onDropped(),
    };
    const open = async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia(MIC_CONSTRAINTS);
        opened.stream = stream;
        const recorder = await ClipRecorder.create(stream, (level) => onLevelRef.current(level));
        opened.recorder = recorder;
        if (cancelled) {
          close();
          return;
        }
        const sent = tokenRef.current;
        const voice = await RealtimeVoice.connect(stream, sent, relay);
        opened.voice = voice;
        if (cancelled) {
          close();
          return;
        }
        // Only if no turn was graded meanwhile: that turn's token is newer than the one re-issued here.
        if (voice.sessionToken && tokenRef.current === sent) {
          adoptToken(voice.sessionToken);
        }
        liveRef.current = { stream, recorder, voice };
        const mode = modeRef.current;
        voice.setMode(mode);
        setMicEnabled(stream, mode === "open");
        setDropped(false);
        setConnected(true);
        // R-FAIL-9: after a reconnect the passes are in the token; only the last lines are repeated,
        // and not if a recording is already saying them.
        if (!recordingRef.current) {
          lastSaidRef.current = promptsRef.current;
          watch.expect(promptsRef.current);
          voice.say(linesToInstructions(promptsRef.current, lang));
        }
        setCaption(captionOf(promptsRef.current));
      } catch (err) {
        close();
        if (cancelled) {
          return;
        }
        if (attempt === 0) {
          onFailureRef.current(failureOf(err));
        } else {
          // R-FAIL-9: a reconnect that fails must not throw away the check so far.
          setDropped(true);
          setConnected(false);
          setNotice("Could not reconnect. Try again, or answer from the officer panel.");
        }
      }
    };
    void open();
    return () => {
      cancelled = true;
      liveRef.current = null;
      close();
    };
  }, [adoptToken, attempt, lang, setNotice, tokenRef, watch]);

  const samjhaTalking = speaking || player.speaking;
  useEffect(() => {
    quietSinceRef.current = samjhaTalking ? null : performance.now();
  }, [samjhaTalking]);
  useEffect(() => {
    recordingRef.current = player.speaking;
    recordingSinceRef.current = player.speaking ? performance.now() : null;
  }, [player.speaking]);
  useEffect(() => {
    activeRef.current = turns.view.status === "active";
  }, [turns.view.status]);
  let turn: Turn = "her";
  if (turns.view.status !== "active" && !samjhaTalking) {
    turn = "done";
  } else if (!(connected || dropped)) {
    turn = "connecting";
  } else if (turns.busy) {
    turn = "thinking";
  } else if (listening) {
    turn = "listening";
  } else if (samjhaTalking) {
    turn = "samjha";
  }

  const waitingForHer = turn === "her" && turns.mode === "open" && connected;
  useEffect(() => {
    if (!waitingForHer) {
      return;
    }
    const timer = window.setTimeout(() => {
      const question = promptsRef.current.at(-1);
      if (!question || nudgesRef.current >= MAX_NUDGES) {
        return;
      }
      nudgesRef.current += 1;
      sayLines([question]);
    }, SILENCE_NUDGE_MS);
    return () => window.clearTimeout(timer);
  }, [waitingForHer, speaking, sayLines]);

  const holdStart = useCallback(() => {
    const live = liveRef.current;
    if (!live || modeRef.current !== "hold" || busyRef.current || !activeRef.current) {
      return;
    }
    // A press that cuts Samjha off and turns out too short gets the lines again, not silence.
    interruptedRef.current = speakingRef.current || recordingRef.current;
    stopSamjha();
    setMicEnabled(live.stream, true);
    live.voice.beginHeldTurn();
    speechStartRef.current = performance.now();
    setListening(true);
  }, [busyRef, stopSamjha]);

  const holdEnd = useCallback(() => {
    const live = liveRef.current;
    if (!live || speechStartRef.current === null) {
      return;
    }
    setMicEnabled(live.stream, false);
    live.voice.endHeldTurn();
    finishAnswer();
  }, [finishAnswer]);

  const reconnect = useCallback(() => setAttempt((n) => n + 1), []);

  const answerWithSample = useCallback(
    (sample: SampleAnswer) => {
      stopSamjha();
      void submit({ kind: "sample", id: sample.id });
    },
    [stopSamjha, submit],
  );
  const answerWithText = useCallback(
    (text: string) => {
      stopSamjha();
      void submit({ kind: "text", text });
    },
    [stopSamjha, submit],
  );

  return {
    view: turns.view,
    token: turns.token,
    turn,
    mode: turns.mode,
    channel: "live",
    caption: player.speaking ? player.caption : caption,
    heard: turns.heard,
    readings: turns.readings,
    judge: turns.judge,
    lastVerdict: turns.lastVerdict,
    officerNote: turns.officerNote,
    notice: turns.notice,
    dropped,
    holdStart,
    holdEnd,
    reconnect,
    answerWithSample,
    answerWithText,
  };
}
