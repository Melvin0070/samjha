import { afterEach, describe, expect, it, vi } from "vitest";
import { watchCall } from "./speech-guard";

const SLOW_OPEN_MS = 40;
const SHORT_WATCH_MS = 5;
const AFTER_OPEN_MS = 80;

class SlowSocket extends EventTarget {
  static readonly OPEN = 1;
  static last: SlowSocket | null = null;
  readyState = 0;

  constructor() {
    super();
    SlowSocket.last = this;
    setTimeout(() => {
      this.readyState = SlowSocket.OPEN;
      this.dispatchEvent(new Event("open"));
    }, SLOW_OPEN_MS);
  }

  send(): void {
    // Nothing reads what the watch sends here.
  }

  close(): void {
    this.readyState = 3;
    this.dispatchEvent(new Event("close"));
  }
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("watchCall", () => {
  it("R-GUARD-8: a connection that opens after the watch ended is closed, not left running", async () => {
    vi.stubGlobal("WebSocket", SlowSocket);
    await watchCall({ callId: "call_late", sessionId: "s" }, "sk-test", { lines: [], seq: 0 }, SHORT_WATCH_MS);
    await new Promise((resolve) => setTimeout(resolve, AFTER_OPEN_MS));
    expect(SlowSocket.last?.readyState).toBe(3);
  });
});
