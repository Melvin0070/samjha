import { CallWatch, type TurnLines } from "@/core/call-watch";
import { openSideband, type Sideband } from "./sideband";
import { readSignedInstructions } from "./signed-lines";

// R-GUARD-8: the server's watch on what the voice says. One connection per call,
// held by this process for the life of the call. It learns each turn's lines from
// the call itself, so the route that grades a turn need not be in this process.

/** A call that outlives this has been abandoned. */
export const MAX_CALL_MS = 30 * 60 * 1000;
/** From the verdict being ready: the turn waits this long for the lines to be confirmed on the call, in all. */
const HAND_OVER_TIMEOUT_MS = 1500;
/** A hand-over connection nobody used is closed after this, whichever way the route returned. */
const HAND_OVER_IDLE_MS = 30_000;

const globalStore = globalThis as { __samjhaWatchedCalls?: Set<string> };

function watched(): Set<string> {
  globalStore.__samjhaWatchedCalls ??= new Set();
  return globalStore.__samjhaWatchedCalls;
}

/**
 * Watches a call for `forMs`, or until the call ends. The promise settles when
 * the watch does and never rejects: a watch that cannot start leaves the
 * browser's own check in place.
 */
export function watchCall(
  call: { callId: string; sessionId: string },
  apiKey: string,
  initial: TurnLines,
  forMs: number,
): Promise<void> {
  const { callId, sessionId } = call;
  if (watched().has(callId)) {
    return Promise.resolve();
  }
  watched().add(callId);
  const watch = new CallWatch((instructions) => readSignedInstructions(instructions, sessionId), initial);
  return new Promise<void>((resolve) => {
    let line: Sideband | null = null;
    let ended = false;
    const finish = () => {
      if (ended) {
        return;
      }
      ended = true;
      clearTimeout(timer);
      line?.close();
      watched().delete(callId);
      resolve();
    };
    const timer = setTimeout(finish, forMs);
    openSideband(
      callId,
      apiKey,
      (event) => {
        if (!ended && watch.onEvent(event) !== null) {
          line?.send({ type: "response.cancel" });
          line?.send({ type: "output_audio_buffer.clear" });
        }
      },
      finish,
    ).then((opened) => {
      // Attaching can outlast a short watch; a connection that arrives after the end is not kept.
      if (ended) {
        opened.close();
      } else {
        line = opened;
      }
    }, finish);
  });
}

/** True while this process holds a watch on the call. */
export function isWatching(callId: string): boolean {
  return watched().has(callId);
}

export interface HandOver {
  /** Puts the turn's signed lines on the call. False when they could not be confirmed there. */
  deliver(instructions: string): Promise<boolean>;
  /** Drops a connection that will not be used. */
  close(): void;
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
    close() {
      clearTimeout(idle);
      void opening.then((line) => line?.close());
    },
    deliver(instructions) {
      clearTimeout(idle);
      return new Promise<boolean>((resolve) => {
        const finish = (ok: boolean) => {
          clearTimeout(timer);
          confirm = null;
          void opening.then((line) => line?.close());
          resolve(ok);
        };
        // One budget for attaching and confirming, so a connection that hangs cannot hold the turn.
        const timer = setTimeout(() => finish(false), HAND_OVER_TIMEOUT_MS);
        confirm = (seen) => {
          if (seen === instructions) {
            finish(true);
          }
        };
        void opening.then((line) => {
          if (line === null) {
            finish(false);
          } else {
            line.send({ type: "session.update", session: { type: "realtime", instructions } });
          }
        });
      });
    },
  };
}
