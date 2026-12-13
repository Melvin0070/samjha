import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SECOND_LOAN } from "@/core/loan";
import type { SessionResponse, TurnResponse } from "@/lib/api-types";
import { resetConfigForTests } from "@/lib/config";
import { POST as release } from "../release/route";
import { POST as turn } from "../turn/route";
import { POST as revise } from "./revise/route";
import { POST as start } from "./route";

function json(path: string, body: unknown): Request {
  return new Request(`http://localhost${path}`, { method: "POST", body: JSON.stringify(body) });
}

async function answer(token: string, text: string): Promise<TurnResponse> {
  const form = new FormData();
  form.set("token", token);
  form.set("text", text);
  const response = await turn(new Request("http://localhost/api/turn", { method: "POST", body: form }));
  return (await response.json()) as TurnResponse;
}

beforeEach(() => {
  vi.stubEnv("MOCK", "1");
  resetConfigForTests();
});
afterEach(() => {
  vi.unstubAllEnvs();
  resetConfigForTests();
});

describe("live start on the second loan", () => {
  it("R-VOICE-13: a signing check on the second loan refuses, revises and releases", async () => {
    let current = (await (await start(json("/api/session", { lang: "hi", loanId: SECOND_LOAN.id, flow: "signing" }))).json()) as SessionResponse;
    for (const text of ["24100", "560 शुक्रवार", "50 हफ्ते", "28000", "मर गई तो लोन माफ हो जाएगा", "30 रुपये", "मैंने बीमा नहीं चुना"]) {
      current = await answer(current.token, text);
    }
    expect(current.view.status).toBe("changed");
    current = (await (await revise(json("/api/session/revise", { token: current.token }))).json()) as SessionResponse;
    expect(current.view.loan.cashInHand).toBe(24500);
    current = await answer(current.token, "24500");
    expect(current.view.status).toBe("passed");
    const released = await release(json("/api/release", { token: current.token }));
    expect(released.status).toBe(200);
  });
});
