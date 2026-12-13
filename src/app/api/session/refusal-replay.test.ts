import { existsSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { FACT_ORDER } from "@/core/types";
import type { SessionResponse, TurnResponse } from "@/lib/api-types";
import { resetConfigForTests } from "@/lib/config";
import { POST as session } from "./route";
import { POST as revise } from "./revise/route";
import { POST as turn } from "../turn/route";

function json(path: string, body: object): Request {
  return new Request(`http://localhost${path}`, { method: "POST", body: JSON.stringify(body) });
}

async function answer(token: string, id: string): Promise<TurnResponse> {
  const body = new FormData();
  body.set("token", token);
  body.set("sample", id);
  const response = await turn(new Request("http://localhost/api/turn", { method: "POST", body }));
  expect(response.status).toBe(200);
  return (await response.json()) as TurnResponse;
}

function assertPlayable(response: SessionResponse): void {
  for (const { audioUrl } of response.prompts) {
    expect(audioUrl).toBeTruthy();
    expect(existsSync(join(process.cwd(), "public", audioUrl ?? ""))).toBe(true);
  }
}

beforeEach(() => {
  vi.stubEnv("MOCK", "1");
  resetConfigForTests();
});
afterEach(() => {
  vi.unstubAllEnvs();
  resetConfigForTests();
});

it("R-RUN-10: the keyless Hindi replay has real synthetic audio for every prompt and both signing answers", async () => {
  const started = await session(json("/api/session", { lang: "hi", flow: "signing" }));
  expect(started.ok).toBe(true);
  let flow = (await started.json()) as SessionResponse;
  assertPlayable(flow);
  for (const fact of FACT_ORDER) {
    flow = await answer(flow.token, `${fact}.hi.correct`);
    assertPlayable(flow);
  }
  const changed = await answer(flow.token, "consent.hi.refused");
  expect(changed.view.status).toBe("changed");
  assertPlayable(changed);
  const result = await revise(json("/api/session/revise", { token: changed.token }));
  expect(result.ok).toBe(true);
  const revised = (await result.json()) as SessionResponse;
  assertPlayable(revised);
  expect(revised.prompts[0]?.audioUrl).not.toContain("/audio/hi/explain.cash_in_hand.mp3");
  const passed = await answer(revised.token, "revised-cash.hi.correct");
  expect(passed.view.status).toBe("passed");
  expect(passed.view.demo).toBe(true);
  assertPlayable(passed);
  for (const file of ["consent.hi.refused.wav", "revised-cash.hi.correct.wav"]) {
    expect(existsSync(join(process.cwd(), "public/audio/signing", file))).toBe(true);
  }
});
