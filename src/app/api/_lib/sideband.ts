import type { CallEvent } from "@/core/call-watch";

// A second connection to a live call, from the server. Audio stays between the
// browser and the model; this carries only the call's events and our own.

const URL_REALTIME = "wss://api.openai.com/v1/realtime";
const OPEN_TIMEOUT_MS = 5000;

export interface Sideband {
  send(event: Record<string, unknown>): void;
  close(): void;
}

// The standard constructor takes no headers; Node's accepts them as an option.
type HeaderSocket = new (url: string, init: { headers: Record<string, string> }) => WebSocket;

export function openSideband(
  callId: string,
  apiKey: string,
  onEvent: (event: CallEvent) => void,
  onClose: () => void = () => undefined,
): Promise<Sideband> {
  return new Promise((resolve, reject) => {
    const Socket = WebSocket as unknown as HeaderSocket;
    const socket = new Socket(`${URL_REALTIME}?call_id=${encodeURIComponent(callId)}`, {
      headers: { Authorization: `Bearer ${apiKey}` },
    });
    const timer = setTimeout(() => {
      socket.close();
      reject(new Error("sideband did not open"));
    }, OPEN_TIMEOUT_MS);
    socket.addEventListener("open", () => {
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
    socket.addEventListener("close", onClose);
    socket.addEventListener("message", (message: MessageEvent<string>) => {
      try {
        onEvent(JSON.parse(message.data) as CallEvent);
      } catch {
        // Not an event we can read; nothing to judge.
      }
    });
  });
}
