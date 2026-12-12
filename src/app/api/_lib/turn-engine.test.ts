import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { SEED_LOAN } from "@/core/loan";
import { sampleId } from "@/core/samples";
import { createSession } from "@/core/session";
import type { SessionState } from "@/core/types";

const STARTED = "2026-12-12T10:00:00.000Z";

let engine: typeof import("./turn-engine");

beforeAll(async () => {
  vi.stubEnv("MOCK", "1");
  vi.resetModules();
  engine = await import("./turn-engine");
});

afterAll(() => {
  vi.unstubAllEnvs();
});

function start(): SessionState {
  return createSession(SEED_LOAN, "hi", "s-engine", STARTED).state;
}

describe("one judge for every channel (R-TEL-1)", () => {
  it("R-TEL-1: grades a recorded answer and steps the session without committing anything", async () => {
    const state = start();
    const graded = await engine.gradeTurn(state, { kind: "sample", id: sampleId("cash_in_hand", "hi", "correct") });
    expect(graded.ok).toBe(true);
    if (!graded.ok) {
      return;
    }
    expect(graded.grade.verdict).toBe("pass");
    expect(graded.result.state.factIndex).toBe(1);
    expect(graded.prompts.length).toBeGreaterThan(0);
    expect(state.factIndex).toBe(0);
  });

  it("R-TEL-1: a wrong answer on any channel is counted by the same reducer", async () => {
    const graded = await engine.gradeTurn(start(), { kind: "sample", id: sampleId("cash_in_hand", "hi", "wrong") });
    expect(graded.ok && graded.grade.verdict).toBe("fail");
    expect(graded.ok && graded.result.state.facts[0]?.failures).toBe(1);
  });

  it("R-TEL-1: refuses an answer for a session that is no longer active", async () => {
    const done: SessionState = { ...start(), status: "branch_review" };
    const graded = await engine.gradeTurn(done, { kind: "text", text: "38600" });
    expect(graded).toMatchObject({ ok: false, status: 409 });
  });
});

describe("an answer spoken on a call (R-TEL-5)", () => {
  it("R-TEL-5: silence on a call is asked again, recorded as the phone channel, and is no demonstration", async () => {
    const graded = await engine.gradeTurn(start(), { kind: "audio", audio: new Blob([]), channel: "phone" });
    expect(graded.ok).toBe(true);
    if (!graded.ok) {
      return;
    }
    expect(graded.grade.verdict).toBe("noise");
    expect(graded.result.state.demo).not.toBe(true);
    expect(graded.result.state.ledger.find((turn) => turn.speaker === "borrower")?.channel).toBe("phone");
  });

  it("R-TEL-5: an app answer keeps the voice channel when none is named", async () => {
    const graded = await engine.gradeTurn(start(), { kind: "audio", audio: new Blob([]) });
    expect(graded.ok && graded.result.state.ledger.find((turn) => turn.speaker === "borrower")?.channel).toBe("voice");
  });
});
