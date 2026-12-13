import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetRateLimitsForTests } from "@/app/api/_lib/rate-limit";
import * as records from "@/app/api/_lib/record";
import { resetStoreForTests } from "@/app/api/_lib/store";
import { registerSession, resetSessionsForTests } from "@/app/api/_lib/session-store";
import { SEED_LOAN } from "@/core/loan";
import { createSession } from "@/core/session";
import { FACT_ORDER } from "@/core/types";
import type { TurnResponse } from "@/lib/api-types";
import { resetConfigForTests } from "@/lib/config";
import { signState, verifyToken } from "@/lib/token";
import { POST } from "./route";

const save = vi.spyOn(records, "saveFinishedRecord");

function answer(token: string, value: string, field = "sample") {
  const body = new FormData();
  body.set("token", token);
  body.set(field, value);
  body.set("outcome", "passed");
  body.set("channel", "phone");
  return POST(new Request("http://localhost/api/turn", { method: "POST", body }));
}

async function beforeLastAnswer(signing = false): Promise<string> {
  const { state } = createSession(SEED_LOAN, "hi", "test-record", "2026-12-13T00:00:00Z", signing ? "signing" : undefined);
  registerSession(state);
  let token = signState(state);
  for (const fact of signing ? FACT_ORDER : FACT_ORDER.slice(0, -1)) {
    const result = await answer(token, `${fact}.hi.correct`);
    expect(result.status).toBe(200);
    token = ((await result.json()) as TurnResponse).token;
  }
  expect(save).not.toHaveBeenCalled();
  return token;
}

beforeEach(() => {
  vi.stubEnv("MOCK", "1");
  resetConfigForTests();
  resetRateLimitsForTests();
  resetSessionsForTests();
  resetStoreForTests();
  save.mockClear();
});

afterEach(() => {
  vi.unstubAllEnvs();
  resetConfigForTests();
  resetSessionsForTests();
  resetStoreForTests();
});

describe("recording committed app turns", () => {
  it("R-REC-3, R-REC-4: only the winning turn's signed state reaches the app record writer", async () => {
    const token = await beforeLastAnswer();
    const responses = await Promise.all([answer(token, "penalty.hi.correct"), answer(token, "50 रुपये", "text")]);
    expect(responses.map((response) => response.status).sort()).toEqual([200, 409]);
    const winner = responses.find((response) => response.ok);
    if (!winner) throw new Error("Expected a committed turn");
    const result = (await winner.json()) as TurnResponse;
    expect(result.view.status).toBe("passed");
    expect(save).toHaveBeenCalledExactlyOnceWith(verifyToken(result.token), { channel: "app" });
  });

  it.each([
    ["changed", "sample", "consent.hi.refused"],
    ["declined", "text", "मुझे लोन नहीं चाहिए"],
  ])("R-REC-3: records %s before release or revision, ignoring client claims", async (outcome, field, value) => {
    const response = await answer(await beforeLastAnswer(true), value, field);
    expect(response.status).toBe(200);
    const result = (await response.json()) as TurnResponse;
    expect(result.view.status).toBe(outcome);
    expect(save).toHaveBeenCalledExactlyOnceWith(verifyToken(result.token), { channel: "app" });
  });

  it("R-REC-3: simultaneous identical answers get the same response and leave one sealed record", async () => {
    const token = await beforeLastAnswer();
    const [first, retry] = await Promise.all([answer(token, "penalty.hi.correct"), answer(token, "penalty.hi.correct")]);
    expect(first.status).toBe(200);
    expect(retry.status).toBe(200);
    expect(await retry.json()).toEqual(await first.json());
    const saved = await records.listFinishedRecords();
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({ outcome: "passed", channel: "app" });
    expect(records.verifyFinishedRecord(saved[0]).valid).toBe(true);
  });

  it("R-REC-3, R-REC-4: storage failure is named without leaking details, and retry saves the same committed ending", async () => {
    const token = await beforeLastAnswer();
    save.mockRejectedValueOnce(new Error("sk-test"));
    const failure = await answer(token, "penalty.hi.correct");
    expect(failure.status).toBe(503);
    expect(await failure.json()).toEqual({ error: "record store unavailable" });
    const retry = await answer(token, "penalty.hi.correct");
    expect(retry.status).toBe(200);
    expect(save).toHaveBeenCalledTimes(2);
    expect(save.mock.calls[1]).toEqual(save.mock.calls[0]);
  });

  it("R-REC-4: a forged request receives the normal refusal and cannot create a record", async () => {
    const response = await answer("forged", "penalty.hi.correct");
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: "invalid token" });
    expect(save).not.toHaveBeenCalled();
  });
});
