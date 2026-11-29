import type { CallEvent } from "@/core/call-watch";

// A second connection to a live call, from the server. Audio stays between the
// browser and the model; this carries only the call's events and our own.

const URL_REALTIME = "wss://api.openai.com/v1/realtime";
/** Attaching takes about a second when it works; one that has not opened by now will not. */
const OPEN_TIMEOUT_MS = 2500;
const OPEN_ATTEMPTS = 3;

export interface Sideband {
  send(event: Record<string, unknown>): void;
  close(): void;
}

// The standard constructor takes no headers; Node's accepts them as an option.
type HeaderSocket = new (url: string, init: { headers: Record<string, string> }) => WebSocket;

/** Attaches to the call, trying again when a connection fails or hangs: attaching is not always reliable. */
export async function openSideband(
  callId: string,
  apiKey: string,
  onEvent: (event: CallEvent) => void,
  onClose: () => void = () => undefined,
): Promise<Sideband> {
  let lastError: unknown = new Error("sideband failed");
  for (let attempt = 0; attempt < OPEN_ATTEMPTS; attempt += 1) {
    try {
      return await openOnce(callId, apiKey, onEvent, onClose);
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError instanceof Error ? lastError : new Error("sideband failed");
}

function openOnce(
  callId: string,
  apiKey: string,
  onEvent: (event: CallEvent) => void,
  onClose: () => void,
): Promise<Sideband> {
  return new Promise((resolve, reject) => {
    const Socket = WebSocket as unknown as HeaderSocket;
    const socket = new Socket(`${URL_REALTIME}?call_id=${encodeURIComponent(callId)}`, {
      headers: { Authorization: `Bearer ${apiKey}` },
    });
    let opened = false;
    const timer = setTimeout(() => {
      socket.close();
      reject(new Error("sideband did not open"));
    }, OPEN_TIMEOUT_MS);
    socket.addEventListener("open", () => {
      opened = true;
      clearTimeout(timer);
      resolve({
        send: (event) => {
          if (socket.readyState === WebSocket.OPEN) {
            socket.send(JSON.stringify(event));
          }
        },
        close: () => socket.close(),
      });
    });
    socket.addEventListener("error", () => {
      clearTimeout(timer);
      reject(new Error("sideband failed"));
    });
    // Only a connection that opened can end the watch; a failed attempt is retried.
    socket.addEventListener("close", () => {
      if (opened) {
        onClose();
      }
    });
    socket.addEventListener("message", (message: MessageEvent<string>) => {
      try {
        onEvent(JSON.parse(message.data) as CallEvent);
      } catch {
        // Not an event we can read; nothing to judge.
      }
    });
  });
}
