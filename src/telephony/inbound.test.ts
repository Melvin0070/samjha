import { describe, expect, it, vi } from "vitest";
import { memoryStore } from "@/app/api/_lib/store";
import { createInboundAdmission } from "./inbound";

const SIX_MINUTES = 360_000;
const DAY_LIMIT = 20;

function setup() {
  let now = Date.parse("2026-12-13T23:59:00Z");
  const clock = () => now;
  const store = memoryStore(clock);
  const restart = () => createInboundAdmission(store, clock);
  return { calls: restart(), restart, advance: (ms: number) => { now += ms; }, clock, store };
}

describe("R-TEL-25 inbound admission", () => {
  it("R-TEL-25 admits three racing callers, counting duplicate answers only once", async () => {
    const { calls, restart, clock } = setup();
    const deadline = clock() + SIX_MINUTES;
    const answers = ["a", "a", "b", "c", "d"].map((id) => calls.admit(id));
    expect(await Promise.all(answers)).toEqual([deadline, deadline, deadline, deadline, null]);
    const after = restart();
    expect(await after.deadline("d")).toBeNull();
    expect(await after.admit("d")).toBeNull();
    await Promise.all([after.finish("b"), after.finish("b")]);
    expect(await after.deadline("b")).toBeNull();
    expect(await after.admit("b")).toBeNull();
    expect(await after.admit("d")).toBe(deadline);
    expect(await after.admit("e")).toBeNull();
  });

  it("R-TEL-25 preserves the deadline across midnight and frees unopened calls at six minutes", async () => {
    const { calls, restart, advance, clock } = setup();
    const deadline = clock() + SIX_MINUTES;
    for (const id of ["a", "b", "c"]) await calls.admit(id);
    advance(SIX_MINUTES - 1);
    const after = restart();
    expect(await after.deadline("a")).toBe(deadline);
    expect(await after.admit("a")).toBe(deadline);
    expect(await after.admit("d")).toBeNull();
    advance(1);
    expect(await after.admit("a")).toBeNull();
    expect(await after.deadline("a")).toBeNull();
    expect(await after.admit("d")).toBe(clock() + SIX_MINUTES);
  });

  it("R-TEL-25 charges only new admissions, even at the daily limit and after restart", async () => {
    const { calls, restart, advance, clock } = setup();
    const deadline = clock() + SIX_MINUTES;
    for (const id of ["a", "b", "c"]) await calls.admit(id);
    for (let i = 0; i < DAY_LIMIT; i++) {
      expect(await calls.admit("blocked")).toBeNull();
      expect(await calls.admit("a")).toBe(deadline);
    }
    await calls.finish("unknown");
    await calls.finish("b");
    for (let i = 3; i < DAY_LIMIT; i++) {
      const id = `extra-${i}`;
      expect(await calls.admit(id)).toBe(deadline);
      await calls.finish(id);
    }
    const after = restart();
    expect(await after.admit("new")).toBeNull();
    expect(await after.admit("a")).toBe(deadline);
    advance(60_000);
    expect(await after.admit("b")).toBeNull();
    expect(await after.admit("new")).toBe(clock() + SIX_MINUTES);
  });

  it("R-TEL-25 fails closed on unavailable or corrupt state without poisoning the queue", async () => {
    const { calls, store, clock } = setup();
    vi.spyOn(store, "get").mockResolvedValueOnce("[{}]");
    await expect(calls.admit("lost")).rejects.toThrow();
    vi.spyOn(store, "set").mockRejectedValueOnce(new Error("offline"));
    await expect(calls.admit("lost")).rejects.toThrow("offline");
    expect(await calls.deadline("lost")).toBeNull();
    expect(await calls.admit("next")).toBe(clock() + SIX_MINUTES);
  });
});
