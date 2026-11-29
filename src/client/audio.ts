// iOS Safari lets a page play sound only from an audio element that was first
// played inside a tap, and speech synthesis only once it was first used inside
// one. Every recorded line and answer is played on one shared element, primed
// by the tap that starts the check or asks a question; a fresh `new Audio()`
// created after an await would stay silent there.

import { encodeWav } from "./wav";

const SILENCE_RATE = 8000;
const SILENCE_SAMPLES = 400;

let shared: HTMLAudioElement | null = null;
let primed = false;
let silenceUrl: string | null = null;
/** Ends whatever the shared element is playing now, so a new clip can take it. */
let stopCurrent: (() => void) | null = null;

function element(): HTMLAudioElement {
  if (!shared) {
    shared = new Audio();
    shared.preload = "auto";
  }
  return shared;
}

/** Call synchronously inside a tap handler, before any await. */
export function unlockAudio(): void {
  if (typeof window === "undefined" || primed) {
    return;
  }
  const audio = element();
  silenceUrl ??= URL.createObjectURL(
    new Blob([encodeWav(new Float32Array(SILENCE_SAMPLES), SILENCE_RATE)], { type: "audio/wav" }),
  );
  if (!stopCurrent) {
    audio.src = silenceUrl;
    audio
      .play()
      .then(() => {
        primed = true;
      })
      .catch(() => undefined);
  }
  if (typeof speechSynthesis !== "undefined") {
    speechSynthesis.speak(new SpeechSynthesisUtterance(""));
  }
}

/**
 * Plays `url` on the shared element. Resolves true when it played through, was
 * stopped by `signal` or was taken over by another clip; false when it could
 * not play.
 */
export function playShared(url: string, signal: AbortSignal): Promise<boolean> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve(true);
      return;
    }
    stopCurrent?.();
    const audio = element();
    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) {
        return;
      }
      settled = true;
      signal.removeEventListener("abort", onAbort);
      audio.onended = null;
      audio.onerror = null;
      if (stopCurrent === stop) {
        stopCurrent = null;
        audio.pause();
      }
      resolve(ok);
    };
    const stop = () => finish(true);
    const onAbort = () => finish(true);
    stopCurrent = stop;
    signal.addEventListener("abort", onAbort);
    audio.onended = () => finish(true);
    audio.onerror = () => finish(false);
    audio.src = url;
    audio.play().catch(() => finish(false));
  });
}
