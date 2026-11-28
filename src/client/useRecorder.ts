"use client";

import { useCallback, useEffect, useRef, useState } from "react";

const PREFERRED_MIME = "audio/webm;codecs=opus";
const FALLBACK_MIME = "audio/webm";
const FFT_SIZE = 512;
const LEVEL_GAIN = 4;
/** Smooths the ring so it breathes rather than flickers. */
const LEVEL_SMOOTHING = 0.6;

export class MicDeniedError extends Error {
  constructor(cause?: unknown) {
    super("Microphone permission was denied", { cause });
    this.name = "MicDeniedError";
  }
}

function pickMime(): string | undefined {
  if (typeof MediaRecorder === "undefined") return undefined;
  if (MediaRecorder.isTypeSupported(PREFERRED_MIME)) return PREFERRED_MIME;
  if (MediaRecorder.isTypeSupported(FALLBACK_MIME)) return FALLBACK_MIME;
  return undefined;
}

export function recorderSupported(): boolean {
  return (
    typeof navigator !== "undefined" &&
    Boolean(navigator.mediaDevices?.getUserMedia) &&
    typeof MediaRecorder !== "undefined"
  );
}

interface Options {
  /** Called every animation frame with a 0..1 level; kept out of React state to avoid 60 fps renders. */
  onLevel?: (level: number) => void;
}

export function useRecorder({ onLevel }: Options = {}) {
  const [recording, setRecording] = useState(false);
  const streamRef = useRef<MediaStream | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const rafRef = useRef<number | null>(null);
  const onLevelRef = useRef(onLevel);
  const startingRef = useRef<Promise<void> | null>(null);
  const cancelledRef = useRef(false);

  useEffect(() => {
    onLevelRef.current = onLevel;
  }, [onLevel]);

  const stopMeter = useCallback(() => {
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    onLevelRef.current?.(0);
  }, []);

  const runMeter = useCallback(() => {
    const analyser = analyserRef.current;
    if (!analyser) return;
    const data = new Uint8Array(analyser.fftSize);
    let smoothed = 0;
    const tick = () => {
      analyser.getByteTimeDomainData(data);
      let sum = 0;
      for (const v of data) {
        const centred = (v - 128) / 128;
        sum += centred * centred;
      }
      const rms = Math.sqrt(sum / data.length);
      smoothed = smoothed * LEVEL_SMOOTHING + Math.min(1, rms * LEVEL_GAIN) * (1 - LEVEL_SMOOTHING);
      onLevelRef.current?.(smoothed);
      rafRef.current = requestAnimationFrame(tick);
    };
    tick();
  }, []);

  // The stream stays open for the whole session so only the first hold triggers a permission prompt.
  const ensureStream = useCallback(async (): Promise<MediaStream> => {
    if (streamRef.current) return streamRef.current;
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
    } catch (err) {
      const name = err instanceof DOMException ? err.name : "";
      if (name === "NotAllowedError" || name === "SecurityError" || name === "NotFoundError") {
        throw new MicDeniedError(err);
      }
      throw err;
    }
    streamRef.current = stream;
    const ctx = new AudioContext();
    const source = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = FFT_SIZE;
    source.connect(analyser);
    ctxRef.current = ctx;
    analyserRef.current = analyser;
    return stream;
  }, []);

  const start = useCallback(async () => {
    if (!recorderSupported()) throw new MicDeniedError();
    cancelledRef.current = false;
    const starting = (async () => {
      const stream = await ensureStream();
      if (cancelledRef.current) return;
      await ctxRef.current?.resume();
      const mime = pickMime();
      const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      chunksRef.current = [];
      rec.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      rec.start();
      recorderRef.current = rec;
      setRecording(true);
      runMeter();
    })();
    startingRef.current = starting;
    try {
      await starting;
    } finally {
      startingRef.current = null;
    }
  }, [ensureStream, runMeter]);

  /** Returns null when the hold ended before recording began (e.g. during the permission prompt). */
  const stop = useCallback(async (): Promise<Blob | null> => {
    if (startingRef.current) {
      cancelledRef.current = true;
      await startingRef.current.catch(() => undefined);
    }
    const rec = recorderRef.current;
    recorderRef.current = null;
    stopMeter();
    setRecording(false);
    if (!rec || rec.state === "inactive") return null;
    const done = new Promise<void>((resolve) => {
      rec.onstop = () => resolve();
    });
    rec.stop();
    await done;
    return new Blob(chunksRef.current, { type: rec.mimeType || FALLBACK_MIME });
  }, [stopMeter]);

  useEffect(
    () => () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      if (recorderRef.current && recorderRef.current.state !== "inactive") recorderRef.current.stop();
      for (const track of streamRef.current?.getTracks() ?? []) track.stop();
      void ctxRef.current?.close();
    },
    [],
  );

  return { recording, start, stop };
}
