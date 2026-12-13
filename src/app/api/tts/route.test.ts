import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Prompt, SessionResponse } from "@/lib/api-types";
import { resetConfigForTests } from "@/lib/config";
import { POST as prepare } from "../session/route";
import { POST as synthesize } from "./route";

const FAKE_TTS = vi.fn(() => Promise.resolve(Response.json({ audios: ["ZGVtby1hdWRpbw=="] })));

function post(path: string, body: unknown): Request {
  return new Request(`http://localhost${path}`, { method: "POST", body: JSON.stringify(body) });
}

async function issued(): Promise<Prompt> {
  const response = await prepare(post("/api/session", { flow: "signing", lang: "hi", loanId: "loan-rekha-002" }));
  expect(response.status).toBe(200);
  const body = (await response.json()) as SessionResponse;
  const prompt = body.prompts.find((p) => p.audioUrl === null);
  if (!prompt) throw new Error("Expected an unrecorded prompt");
  return prompt;
}

beforeEach(() => {
  vi.stubEnv("MOCK", "0");
  vi.stubEnv("SARVAM_API_KEY", "sk-test");
  vi.stubEnv("OPENAI_API_KEY", "");
  vi.stubGlobal("fetch", FAKE_TTS);
  FAKE_TTS.mockClear();
  resetConfigForTests();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  resetConfigForTests();
});

describe("issued TTS", () => {
  it("R-VOICE-10: refuses unsigned text without invoking the provider", async () => {
    const response = await synthesize(post("/api/tts", { text: "यह एक वाक्य है।", lang: "hi" }));
    expect(response.ok).toBe(false);
    expect(FAKE_TTS).not.toHaveBeenCalled();
  });

  it("R-VOICE-10: synthesizes exactly a server-issued prompt and refuses altered text or language", async () => {
    const { text, lang, audioTicket } = await issued();
    expect(audioTicket).toBeTruthy();
    const response = await synthesize(post("/api/tts", { text, lang, audioTicket }));
    expect(response.headers.get("content-type")).toContain("audio/mpeg");
    expect(await response.text()).toBe("demo-audio");
    expect(FAKE_TTS).toHaveBeenCalledTimes(1);
    expect((await synthesize(post("/api/tts", { text: `${text} दूसरा वाक्य`, lang, audioTicket }))).ok).toBe(false);
    expect((await synthesize(post("/api/tts", { text, lang: "bho", audioTicket }))).ok).toBe(false);
    expect(FAKE_TTS).toHaveBeenCalledTimes(1);
  });
});
