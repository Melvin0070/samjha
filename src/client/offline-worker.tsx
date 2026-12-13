"use client";

import { useEffect } from "react";

/**
 * Registers public/sw.js (R-OFF-1). The build id names its cache; the layout passes null in
 * development, where nothing is registered.
 */
export function OfflineWorker({ build }: { build: string | null }) {
  useEffect(() => {
    if (!build || !("serviceWorker" in navigator)) {
      return;
    }
    void navigator.serviceWorker.register(`/sw.js?v=${encodeURIComponent(build)}`).catch(() => undefined);
  }, [build]);
  return null;
}

/** Asks the worker to keep these recorded lines on the phone before the signal goes. */
export function warmLines(urls: string[]): void {
  navigator.serviceWorker?.controller?.postMessage({ type: "warm", urls });
}
