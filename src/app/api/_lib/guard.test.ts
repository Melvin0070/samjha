import { afterEach, describe, expect, it, vi } from "vitest";
import { errorCause, guarded } from "./guard";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("guarded routes", () => {
  it("R-GUARD-12: a server error is logged with its cause, never her words or a number", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const route = guarded(async (_req: Request) => {
      throw new TypeError('Grade failed on "अड़तीस हज़ार छह सौ" for 38600 at हाथ');
    });
    const res = await route(new Request("http://localhost/api/turn", { method: "POST" }));
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "internal error" });
    expect(log).toHaveBeenCalledOnce();
    const line = String(log.mock.calls[0]?.[0]);
    expect(line).toContain("POST /api/turn");
    expect(line).toContain("TypeError: Grade failed on");
    expect(line).not.toMatch(/\d/);
    expect(line).not.toMatch(/[\u0900-\u097f]/);
  });

  it("R-GUARD-12: a thrown non-error still names its type", () => {
    expect(errorCause("x")).toBe("string: ");
  });
});
