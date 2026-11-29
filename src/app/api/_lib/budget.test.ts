import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { within } from "./budget";

const BUDGET_MS = 100;

function after<T>(ms: number, value: T): Promise<T> {
  return new Promise((resolve) => setTimeout(() => resolve(value), ms));
}

describe("within", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("R-FAIL-10: work that answers in time is used", async () => {
    const result = within(after(BUDGET_MS / 2, "answer"), BUDGET_MS, "fallback");
    await vi.advanceTimersByTimeAsync(BUDGET_MS);
    await expect(result).resolves.toBe("answer");
  });

  it("R-FAIL-10: work that is late gives way to the fallback at the budget, not when it finishes", async () => {
    let settled: string | null = null;
    void within(after(BUDGET_MS * 10, "answer"), BUDGET_MS, "fallback").then((value) => {
      settled = value;
    });
    await vi.advanceTimersByTimeAsync(BUDGET_MS);
    expect(settled).toBe("fallback");
  });

  it("R-FAIL-10: work that fails gives the fallback at once", async () => {
    await expect(within(Promise.reject(new Error("down")), BUDGET_MS, "fallback")).resolves.toBe("fallback");
  });
});
