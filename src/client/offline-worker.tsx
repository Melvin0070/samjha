"use client";

import { useEffect } from "react";

/** Registers public/sw.js in a production build only (R-OFF-1). The build id names its cache. */
export function OfflineWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) {
      return;
    }
    const build = process.env.NEXT_PUBLIC_BUILD_ID ?? "unknown";
    void navigator.serviceWorker.register(`/sw.js?v=${encodeURIComponent(build)}`).catch(() => undefined);
  }, []);
  return null;
}

/** Asks the worker to keep these recorded lines on the phone before the signal goes. */
export function warmLines(urls: string[]): void {
  navigator.serviceWorker?.controller?.postMessage({ type: "warm", urls });
}
