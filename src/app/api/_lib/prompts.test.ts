import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { SEED_LOAN } from "@/core/loan";
import { createSession, sayItemText } from "@/core/session";
import type { SayItem } from "@/core/types";

const fetchSpy = vi.fn(() => new Promise<Response>(() => undefined));
let prompts: typeof import("./prompts");

beforeAll(async () => {
  vi.stubEnv("OPENAI_API_KEY", "sk-test");
  vi.stubEnv("MOCK", "");
  vi.stubGlobal("fetch", fetchSpy);
  vi.resetModules();
  prompts = await import("./prompts");
});

afterAll(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("resolvePrompts", () => {
  it("R-FAIL-10: a re-explanation item is spoken as recorded, without waiting on a model", async () => {
    const { state } = createSession(SEED_LOAN, "hi", "s", "t");
    const item: SayItem = { kind: "reexplain", factId: "instalment", attempt: 1, owed: ["amount"] };
    const [line] = await prompts.resolvePrompts([item], state);
    expect(line?.text).toBe(sayItemText(item, state));
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
