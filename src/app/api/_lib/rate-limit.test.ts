import { beforeEach, describe, expect, it } from "vitest";
import { rateLimited, resetRateLimitsForTests } from "./rate-limit";

const TURNS_PER_SESSION = 30;
const ANONYMOUS_SESSIONS = 25;

const request = () => new Request("http://localhost/api/turn", { method: "POST" });

describe("rate limits (R-RUN-1)", () => {
  beforeEach(resetRateLimitsForTests);

  it("limits turns per session, so one borrower's check does not use up another's", () => {
    for (let n = 0; n < TURNS_PER_SESSION; n += 1) {
      expect(rateLimited("turn", request(), "a")).toBe(false);
    }
    expect(rateLimited("turn", request(), "a")).toBe(true);
    expect(rateLimited("turn", request(), "b")).toBe(false);
  });

  it("does not pool every caller behind a proxy-less container into one client", () => {
    for (let n = 0; n < ANONYMOUS_SESSIONS; n += 1) {
      expect(rateLimited("session", request())).toBe(false);
    }
  });
});
