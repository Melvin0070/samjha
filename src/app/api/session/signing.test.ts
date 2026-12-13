import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LOANS, SEED_LOAN } from "@/core/loan";
import type { SessionResponse, TurnResponse } from "@/lib/api-types";
import { POST as start } from "./route";
import { POST as revise } from "./revise/route";
import { POST as turn } from "../turn/route";
import { resetConfigForTests } from "@/lib/config";

function json(path: string, body: unknown): Request {
  return new Request(`http://localhost${path}`, { method: "POST", body: JSON.stringify(body) });
}

async function answer(token: string, text: string): Promise<TurnResponse> {
  const form = new FormData();
  form.set("token", token);
  form.set("text", text);
  const response = await turn(new Request("http://localhost/api/turn", { method: "POST", body: form }));
  expect(response.status).toBe(200);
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

describe("signing routes", () => {
  it.each([
    [{ cashInHand: SEED_LOAN.cashInHand + 1 }, "cash in hand"],
    [{ totalRepayment: SEED_LOAN.totalRepayment - 1 }, "repayment"],
  ] as const)("R-FACT-4: refuses inconsistent terms and names the failed calculation", async (patch, calculation) => {
    const badId = "test-invalid";
    LOANS[badId] = { ...SEED_LOAN, ...patch, id: badId };
    try {
      const response = await start(json("/api/session", { lang: "hi", loanId: badId }));
      expect(response.status).toBe(422);
      const body = await response.json();
      expect(body.error).toContain(calculation);
      expect(body.token).toBeUndefined();
    } finally {
      delete LOANS[badId];
    }
  });

  it("R-OUT-10: signs one revision at the latest refusal and does not serve original audio for it", async () => {
    const opened = await start(json("/api/session", { lang: "hi", flow: "signing" }));
    expect(opened.status).toBe(200);
    let current = (await opened.json()) as SessionResponse;
    expect(current.view.signing?.phase).toBe("terms");
    const req = () => json("/api/session/revise", { token: current.token });
    expect((await revise(req())).status).toBe(409);
    for (const text of ["38600", "870 मंगलवार", "52 हफ्ते", "45240", "मर गई तो लोन माफ हो जाएगा", "50 रुपये", "मैंने बीमा नहीं चुना"]) {
      current = await answer(current.token, text);
    }
    expect(current.view.status).toBe("changed");
    const results = await Promise.all([revise(req()), revise(req())]);
    expect(results.map((response) => response.status).sort()).toEqual([200, 409]);
    const winner = results.find((response) => response.ok);
    if (!winner) throw new Error("Missing revision");
    const revised = (await winner.json()) as SessionResponse;
    expect(revised.view.loan.cashInHand).toBe(39200);
    expect(revised.view.signing?.insurance).toBe("removed");
    expect(revised.prompts.every((prompt) => prompt.audioUrl?.startsWith("/audio/signing/") || prompt.audioUrl === null)).toBe(true);
    expect((await answer(revised.token, "39200")).view.status).toBe("passed");
  });
});
