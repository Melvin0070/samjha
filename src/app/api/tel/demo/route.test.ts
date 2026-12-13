import { afterEach, expect, it, vi } from "vitest";
import { sampleId } from "@/core/samples";
import { FACT_ORDER } from "@/core/types";
import { TEL_RATE } from "@/telephony/audio";
import { answerClip, lineClip } from "@/telephony/clips";
import { NOTICE_LINE, NOTICE_TEXT } from "@/telephony/notice";
import type { DemoCall } from "@/telephony/demo";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it.each(["", "sk-test"])("R-TEL-28: replays both sides from notice to closing without provider calls (key %s)", async (key) => {
  vi.stubEnv("MOCK", "0");
  vi.stubEnv("OPENAI_API_KEY", key);
  vi.stubEnv("SARVAM_API_KEY", key);
  vi.stubEnv("TEL_WORKER_KEY", key);
  vi.stubEnv("TEL_WORKER_URL", "https://worker.example");
  const network = vi.fn().mockRejectedValue(new Error("Unexpected network request"));
  vi.stubGlobal("fetch", network);
  vi.resetModules();
  const { GET } = await import("./route");
  const response = await GET();
  expect(network).not.toHaveBeenCalled();
  const replay = await response.json() as DemoCall;
  expect(replay.outcome).toBe("passed");
  expect(replay.turns).toHaveLength(FACT_ORDER.length * 2 + 1);
  expect(replay.turns[0].text).toContain(NOTICE_TEXT.hi);
  expect(Object.keys(replay).sort()).toEqual(["mulaw", "outcome", "turns"]);
  const audio = Buffer.from(replay.mulaw, "base64");
  expect(audio.indexOf(lineClip("hi", NOTICE_LINE)!)).toBe(0);
  let after = 0;
  for (const [index, fact] of FACT_ORDER.entries()) {
    const question = replay.turns[index * 2];
    const answer = replay.turns[index * 2 + 1];
    expect(question.speaker).toBe("samjha");
    expect(question.at).toBeGreaterThanOrEqual(after);
    expect(answer).toMatchObject({ speaker: "borrower", fact, verdict: "pass" });
    expect(answer.at).toBeGreaterThan(question.at);
    const bytes = answerClip(sampleId(fact, "hi", "correct"))!;
    expect(audio.indexOf(bytes)).toBe(Math.round(answer.at * TEL_RATE));
    after = answer.at + bytes.length / TEL_RATE;
  }
  expect(replay.turns.at(-1)?.at).toBeGreaterThanOrEqual(after);
  const closing = lineClip("hi", "all_passed")!;
  expect(audio.indexOf(closing)).toBe(audio.length - closing.length);
});
