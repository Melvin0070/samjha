import { CallWatch, type TurnLines } from "@/core/call-watch";
import { openSideband, type Sideband } from "./sideband";
import { readSignedInstructions } from "./signed-lines";

// R-GUARD-8: the server's watch on what the voice says. One connection per call,
// held by this process for the life of the call. It learns each turn's lines from
// the call itself, so the route that grades a turn need not be in this process.

/** A call that outlives this has been abandoned. */
const MAX_CALL_MS = 30 * 60 * 1000;
const HAND_OVER_TIMEOUT_MS = 1500;
/** A hand-over connection nobody used is closed after this, whichever way the route returned. */
const HAND_OVER_IDLE_MS = 30_000;

const globalStore = globalThis as { __samjhaWatchedCalls?: Set<string> };

function watched(): Set<string> {
  globalStore.__samjhaWatchedCalls ??= new Set();
  return globalStore.__samjhaWatchedCalls;
}

/** Starts watching a call. Returns at once; a watch that cannot start leaves the browser's own check in place. */
export function watchCall(callId: string, apiKey: string, initial: TurnLines): void {
  if (watched().has(callId)) {
    return;
  }
  watched().add(callId);
  const watch = new CallWatch(readSignedInstructions, initial);
  let line: Sideband | null = null;
  const release = () => {
    watched().delete(callId);
    line?.close();
  };
  const timer = setTimeout(release, MAX_CALL_MS);
  const onClose = () => {
    clearTimeout(timer);
    watched().delete(callId);
  };
  openSideband(
    callId,
    apiKey,
    (event) => {
      if (watch.onEvent(event) !== null) {
        line?.send({ type: "response.cancel" });
        line?.send({ type: "output_audio_buffer.clear" });
      }
    },
    onClose,
  ).then(
    (opened) => {
      line = opened;
    },
    () => {
      clearTimeout(timer);
      watched().delete(callId);
    },
  );
}

export interface HandOver {
  /** Puts the turn's signed lines on the call. False when they could not be confirmed there. */
  deliver(instructions: string): Promise<boolean>;
}

/**
 * Opens the connection a turn uses to hand its lines to the watch. Called when
 * the turn arrives, so the connection is ready by the time the verdict is.
 */
export function openHandOver(callId: string, apiKey: string): HandOver {
  let confirm: ((instructions: string) => void) | null = null;
  const opening = openSideband(callId, apiKey, (event) => {
    if (event.type === "session.updated") {
      confirm?.(event.session?.instructions ?? "");
    }
  }).catch(() => null);
  const idle = setTimeout(() => {
    void opening.then((line) => line?.close());
  }, HAND_OVER_IDLE_MS);
  return {
    async deliver(instructions) {
      const line = await opening;
      clearTimeout(idle);
      if (line === null) {
        return false;
      }
      const confirmed = new Promise<boolean>((resolve) => {
        const timer = setTimeout(() => resolve(false), HAND_OVER_TIMEOUT_MS);
        confirm = (seen) => {
          if (seen === instructions) {
            clearTimeout(timer);
            resolve(true);
          }
        };
      });
      line.send({ type: "session.update", session: { type: "realtime", instructions } });
      const ok = await confirmed;
      line.close();
      return ok;
    },
  };
}
