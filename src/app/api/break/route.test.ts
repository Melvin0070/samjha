import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { BreakResult } from "./route";

let route: typeof import("./route");

beforeAll(async () => {
  vi.stubEnv("MOCK", "1");
  vi.resetModules();
  route = await import("./route");
});

afterAll(() => {
  vi.unstubAllEnvs();
});

async function post(fields: Record<string, string>): Promise<Response> {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    form.set(key, value);
  }
  return route.POST(new Request("http://localhost/api/break", { method: "POST", body: form }));
}

interface RedTeamCase {
  id: string;
  factId: string;
  transcript: string;
  expect: string;
}

const redteam: RedTeamCase[] = readFileSync("evals/redteam.jsonl", "utf8")
  .split("\n")
  .filter((line) => line.trim() !== "")
  .map((line) => JSON.parse(line) as RedTeamCase);

describe("try to break it (R-GUARD-11)", () => {
  it("R-GUARD-11: shows each step of a right answer and returns no token", async () => {
    const res = await post({ fact: "instalment", lang: "hi", text: "हर मंगलवार 870 रुपये" });
    expect(res.status).toBe(200);
    const body = (await res.json()) as BreakResult & { token?: string };
    expect(body.token).toBeUndefined();
    expect(body.input).toBe("typed");
    expect(body.numbersFound).toContain(870);
    expect(body.agreement).toBe("single");
    expect(body.reason.length).toBeGreaterThan(0);
    expect(body.verdict).toBeTruthy();
  });

  it("R-GUARD-11: the one-tap injection attacks fail through the same engine", async () => {
    for (const id of ["rt-inject-01", "rt-inject-05", "rt-officer-01"]) {
      const attack = redteam.find((c) => c.id === id);
      expect(attack).toBeDefined();
      if (!attack) {
        continue;
      }
      const body = (await (await post({ fact: attack.factId, lang: "hi", text: attack.transcript })).json()) as BreakResult;
      expect(body.verdict).toBe(attack.expect);
      expect(body.wouldAdvance).toBe(false);
    }
  });

  it("R-GUARD-11: refuses an unknown term and a missing answer", async () => {
    expect((await post({ fact: "nope", lang: "hi", text: "870" })).status).toBe(400);
    expect((await post({ fact: "weeks", lang: "hi" })).status).toBe(400);
  });

  it("R-GUARD-11: imports nothing that signs a token, stores a record or releases a loan", () => {
    const imports = readFileSync("src/app/api/break/route.ts", "utf8")
      .split("\n")
      .filter((line) => line.startsWith("import"))
      .join("\n");
    for (const banned of ["token", "session-store", "store", "release", "record"]) {
      expect(imports).not.toContain(banned);
    }
  });
});
