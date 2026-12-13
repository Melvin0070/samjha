"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { forbiddenSpeech } from "@/core/forbidden-speech";
import type { Prompt } from "@/lib/api-types";
import { fetchTts, isKeyNotSet } from "./api";
import { playShared } from "./audio";

const SPEECH_RATE = 0.85;
const SPEECH_LANG = "hi-IN";
const VOICE_WAIT_MS = 1200;
const READ_MS_PER_CHAR = 70;
const READ_MIN_MS = 1800;
const READ_MAX_MS = 7000;
/** Slower than reading: the browser voice speaks at SPEECH_RATE, and may take a moment to begin. */
const SPEAK_MS_PER_CHAR = 160;
const SPEAK_MIN_MS = 4000;

function abortable(signal: AbortSignal, run: (done: () => void) => () => void): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve();
      return;
    }
    let cleanup: () => void = () => undefined;
    const finish = () => {
      signal.removeEventListener("abort", onAbort);
      cleanup();
      resolve();
    };
    const onAbort = () => finish();
    signal.addEventListener("abort", onAbort);
    cleanup = run(finish);
  });
}

function wait(ms: number, signal: AbortSignal): Promise<void> {
  return abortable(signal, (done) => {
    const id = window.setTimeout(done, ms);
    return () => window.clearTimeout(id);
  });
}

async function hindiVoice(): Promise<SpeechSynthesisVoice | null> {
  if (typeof speechSynthesis === "undefined") return null;
  const find = () =>
    speechSynthesis.getVoices().find((v) => v.localService && v.lang.toLowerCase().startsWith("hi")) ?? null;
  const now = find();
  if (now || speechSynthesis.getVoices().length > 0) return now;
  // Chrome fills the voice list asynchronously on first use.
  await new Promise<void>((resolve) => {
    const id = window.setTimeout(resolve, VOICE_WAIT_MS);
    speechSynthesis.addEventListener(
      "voiceschanged",
      () => {
        window.clearTimeout(id);
        resolve();
      },
      { once: true },
    );
  });
  return find();
}

/**
 * How long a line may take in the browser's own voice before it is given up on:
 * some browsers never fire the end of an utterance, and the conversation must
 * not wait on it for ever.
 */
export function speechDeadline(text: string): number {
  return Math.max(SPEAK_MIN_MS, text.length * SPEAK_MS_PER_CHAR);
}

function speakBrowser(text: string, voice: SpeechSynthesisVoice, signal: AbortSignal): Promise<boolean> {
  let ok = true;
  return abortable(signal, (done) => {
    const utter = new SpeechSynthesisUtterance(text);
    utter.voice = voice;
    utter.lang = SPEECH_LANG;
    utter.rate = SPEECH_RATE;
    utter.onend = () => done();
    utter.onerror = () => {
      ok = false;
      done();
    };
    speechSynthesis.cancel();
    speechSynthesis.speak(utter);
    const deadline = window.setTimeout(() => {
      ok = false;
      done();
    }, speechDeadline(text));
    return () => {
      window.clearTimeout(deadline);
      utter.onend = null;
      utter.onerror = null;
      speechSynthesis.cancel();
    };
  }).then(() => ok);
}

function readingTime(text: string): number {
  return Math.min(READ_MAX_MS, Math.max(READ_MIN_MS, text.length * READ_MS_PER_CHAR));
}

export type VoiceSource = "recorded" | "server" | "browser" | "caption";

export function usePlayer() {
  const [caption, setCaption] = useState<string | null>(null);
  const [speaking, setSpeaking] = useState(false);
  const [source, setSource] = useState<VoiceSource | null>(null);
  const controllerRef = useRef<AbortController | null>(null);
  const ttsDownRef = useRef(false);

  const speakOne = useCallback(async (prompt: Prompt, signal: AbortSignal) => {
    if (forbiddenSpeech(prompt.text)) return false;
    if (prompt.audioUrl && (await playShared(prompt.audioUrl, signal))) {
      if (!signal.aborted) setSource("recorded");
      return !signal.aborted;
    }
    if (signal.aborted) return false;
    if (prompt.audioTicket && !ttsDownRef.current) {
      try {
        const blob = await fetchTts(prompt, signal);
        const url = URL.createObjectURL(blob);
        setSource("server");
        const ok = await playShared(url, signal);
        URL.revokeObjectURL(url);
        if (ok && !signal.aborted) return true;
      } catch (err) {
        if (signal.aborted) return false;
        if (isKeyNotSet(err)) ttsDownRef.current = true;
      }
    }
    if (signal.aborted) return false;
    const voice = await hindiVoice();
    if (voice && !signal.aborted) {
      setSource("browser");
      if (await speakBrowser(prompt.text, voice, signal)) return !signal.aborted;
    }
    if (!signal.aborted) {
      setSource("caption");
      await wait(readingTime(prompt.text), signal);
    }
    return false;
  }, []);

  const play = useCallback(
    async (prompts: Prompt[]) => {
      controllerRef.current?.abort();
      const controller = new AbortController();
      if (prompts.length === 0) {
        // The play this one replaced will not clear `speaking` now that it is no longer current.
        controllerRef.current = null;
        setSpeaking(false);
        return true;
      }
      controllerRef.current = controller;
      setSpeaking(true);
      let complete = true;
      try {
        for (const prompt of prompts) {
          if (controller.signal.aborted) break;
          setCaption(prompt.text);
          if (!(await speakOne(prompt, controller.signal))) complete = false;
        }
        return complete && !controller.signal.aborted;
      } finally {
        if (controllerRef.current === controller) {
          controllerRef.current = null;
          setSpeaking(false);
        }
      }
    },
    [speakOne],
  );

  /** Stops speech and jumps the caption to the last line, which is usually the question. */
  const skip = useCallback((prompts: Prompt[]) => {
    controllerRef.current?.abort();
    controllerRef.current = null;
    setSpeaking(false);
    const last = prompts.at(-1);
    if (last) setCaption(last.text);
  }, []);

  useEffect(() => () => controllerRef.current?.abort(), []);

  return { caption, speaking, source, play, skip };
}
