import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MIC_PROMPT_TIMEOUT_MS, requestMic } from "./mic-permission";

describe("requestMic", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("R-FAIL-15: an unanswered permission prompt offers the fallback, and a late allow still resolves", async () => {
    const stream = {} as MediaStream;
    let allow: (s: MediaStream) => void = () => undefined;
    const onTimeout = vi.fn();
    const pending = requestMic(() => new Promise<MediaStream>((r) => { allow = r; }), onTimeout);
    await vi.advanceTimersByTimeAsync(MIC_PROMPT_TIMEOUT_MS - 1);
    expect(onTimeout).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(onTimeout).toHaveBeenCalledTimes(1);
    allow(stream);
    await expect(pending).resolves.toBe(stream);
  });

  it("R-FAIL-15: a prompt answered in time never offers the fallback", async () => {
    const onTimeout = vi.fn();
    await requestMic(() => Promise.resolve({} as MediaStream), onTimeout);
    await vi.advanceTimersByTimeAsync(MIC_PROMPT_TIMEOUT_MS * 2);
    expect(onTimeout).not.toHaveBeenCalled();
  });
});
