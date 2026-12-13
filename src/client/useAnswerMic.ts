"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ClipRecorder } from "@/agent/clip";

const MAX_ANSWER_MS = 20_000;

export type MicPhase = "idle" | "opening" | "recording";

function release(stream: MediaStream | undefined): void {
  for (const track of stream?.getTracks() ?? []) track.stop();
}

/** One tap to speak, one tap to send. The microphone is open only between the two. */
export function useAnswerMic(onClip: (clip: Blob) => void, onFault: (message: string) => void) {
  const [phase, setPhase] = useState<MicPhase>("idle");
  const stopRef = useRef<((send: boolean) => void) | null>(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      stopRef.current?.(false);
    };
  }, []);

  const start = useCallback(async () => {
    setPhase("opening");
    let stream: MediaStream | undefined;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = await ClipRecorder.create(stream, () => undefined);
      const from = performance.now();
      const limit = window.setTimeout(() => stopRef.current?.(true), MAX_ANSWER_MS);
      stopRef.current = (send) => {
        window.clearTimeout(limit);
        stopRef.current = null;
        const clip = send ? recorder.cut(from, performance.now()) : null;
        recorder.close();
        release(stream);
        if (!mounted.current) return;
        setPhase("idle");
        if (clip) onClip(clip.blob);
        else if (send) onFault("Nothing was heard. Try again, or type her answer.");
      };
      if (!mounted.current) return stopRef.current(false);
      setPhase("recording");
    } catch {
      release(stream);
      if (!mounted.current) return;
      setPhase("idle");
      onFault("Microphone not available. Type her answer instead.");
    }
  }, [onClip, onFault]);

  const stop = useCallback(() => stopRef.current?.(true), []);
  return { phase, start, stop };
}
