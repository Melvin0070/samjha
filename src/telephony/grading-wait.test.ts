import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { memoryStore } from "@/app/api/_lib/store";
import { gradeTurn } from "@/app/api/_lib/turn-engine";
import { sampleId } from "@/core/samples";
import { FACT_ORDER } from "@/core/types";
import { resetConfigForTests } from "@/lib/config";
import { FRAME_SAMPLES, MULAW_SILENCE, mulawDecode, rms, TEL_RATE } from "./audio";
import { Call, type CallLog } from "./call";
import { savedCall } from "./seal";

const CALL_ID = "test-grading";
const CUE_DELAY_MS = 750;
const DEADLINE_MS = 15_000;
const QUIET = new Uint8Array(25 * FRAME_SAMPLES).fill(MULAW_SILENCE);
const SPEECH = new Uint8Array(10 * FRAME_SAMPLES).fill(0x95);

async function pendingAnswer() {
  const store = memoryStore();
  const wait = Promise.withResolvers<void>();
  const log: CallLog[] = [];
  const line = { play: vi.fn<(audio: Uint8Array, mark: string) => void>(), clear: vi.fn(), hangup: vi.fn() };
  const call = new Call({
    callId: CALL_ID, lang: "hi", line, store,
    clip: () => QUIET, newId: () => "session-1", now: () => new Date().toISOString(),
    log: (event) => log.push(event),
    gradeTurn: async (session) => {
      await wait.promise;
      return gradeTurn(session, { kind: "sample", id: sampleId(FACT_ORDER[0], "hi", "correct") });
    },
  });
  await call.start();
  call.played("g1");
  call.media(QUIET);
  call.media(SPEECH);
  call.media(QUIET);
  await vi.advanceTimersByTimeAsync(0);
  expect(call.phase).toBe("grading");
  return { call, line, log, finish: wait.resolve, record: () => savedCall(store, CALL_ID) };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv("MOCK", "1");
  resetConfigForTests();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  resetConfigForTests();
});

describe("while a phone answer is being graded", () => {
  it("R-TEL-27: one brief cue on a slow grade, no new turn, and a late cue checkpoint cannot advance the next question", async () => {
    const { call, line, finish, log, record } = await pendingAnswer();
    const before = await record();
    await vi.advanceTimersByTimeAsync(CUE_DELAY_MS - 1);
    expect(line.play).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(CUE_DELAY_MS * 3);
    expect(line.play).toHaveBeenCalledTimes(2);
    const [audio, mark] = line.play.mock.calls[1];
    expect(rms(mulawDecode(audio))).toBeGreaterThan(0);
    expect(audio.length).toBeLessThan(TEL_RATE / 4);
    expect(await record()).toEqual(before);
    expect(log.map((event) => event.type)).toEqual(["said"]);
    finish();
    await call.idle();
    expect(line.clear).toHaveBeenCalledOnce();
    expect(line.clear.mock.invocationCallOrder[0]).toBeLessThan(line.play.mock.invocationCallOrder[2]);
    expect((await record())?.session.factIndex).toBe(1);
    call.played(mark);
    expect(call.phase).toBe("speaking");
    call.played("g2");
    expect(call.phase).toBe("listening");
    expect(vi.getTimerCount()).toBe(0);
  });

  it("R-TEL-27: acknowledging the cue leaves grading in progress and keeps the next line intact", async () => {
    const { call, line, finish } = await pendingAnswer();
    await vi.advanceTimersByTimeAsync(CUE_DELAY_MS);
    call.played(line.play.mock.calls[1][1]);
    expect(call.phase).toBe("grading");
    finish();
    await call.idle();
    expect(line.clear).not.toHaveBeenCalled();
    expect(call.phase).toBe("speaking");
  });

  it("R-TEL-27: a line that closes as the cue starts does not crash the worker or commit an answer", async () => {
    const { call, line, finish, record } = await pendingAnswer();
    line.play.mockImplementationOnce(() => {
      call.dropped();
      throw new Error("stream closed");
    });
    await vi.advanceTimersByTimeAsync(CUE_DELAY_MS);
    finish();
    await call.idle();
    expect((await record())?.session.factIndex).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("R-TEL-27: a fast grade cancels the pending cue and deadline", async () => {
    const { call, line, finish } = await pendingAnswer();
    finish();
    await call.idle();
    await vi.advanceTimersByTimeAsync(DEADLINE_MS);
    expect(line.play.mock.calls.map(([, mark]) => mark)).toEqual(["g1", "g2"]);
    expect(line.clear).not.toHaveBeenCalled();
    expect(line.hangup).not.toHaveBeenCalled();
  });

  it("R-TEL-26: a hung judge ends the call without more media and a late pass is discarded", async () => {
    const { call, line, log, finish, record } = await pendingAnswer();
    await vi.advanceTimersByTimeAsync(DEADLINE_MS);
    expect(call.phase).toBe("ended");
    await call.idle();
    expect(line.hangup).toHaveBeenCalledOnce();
    const sealed = await record();
    expect(sealed).toMatchObject({ outcome: "not_finished", endReason: "grading_timeout", session: { factIndex: 0 } });
    finish();
    await vi.advanceTimersByTimeAsync(DEADLINE_MS);
    expect(await record()).toEqual(sealed);
    expect(log.map((event) => event.type)).toEqual(["said", "ended"]);
    expect(line.play).toHaveBeenCalledTimes(2);
  });

  it("R-TEL-26: a deadline during reattachment cannot reopen the saved question", async () => {
    const store = memoryStore();
    const line = { play: vi.fn(), clear: vi.fn(), hangup: vi.fn() };
    const deps = {
      callId: CALL_ID, lang: "hi" as const, line, store,
      clip: () => QUIET, newId: () => "session-1", now: () => new Date().toISOString(),
    };
    const first = new Call(deps);
    await first.start();
    await first.dropped();
    const resumed = new Call(deps);
    resumed.start();
    await resumed.timeout("call_limit");
    expect(resumed.phase).toBe("ended");
    expect(line.play).toHaveBeenCalledOnce();
    expect(await savedCall(store, CALL_ID)).toMatchObject({ outcome: "not_finished", endReason: "call_limit" });
  });

  it.each(["media_timeout", "call_limit"] as const)("R-TEL-26: %s interrupts pending grading and seals once", async (reason) => {
    const { call, line, finish, record } = await pendingAnswer();
    await call.timeout(reason);
    await call.timeout(reason);
    expect(await record()).toMatchObject({ outcome: "not_finished", endReason: reason });
    finish();
    await vi.advanceTimersByTimeAsync(DEADLINE_MS);
    expect(line.hangup).toHaveBeenCalledOnce();
    expect(line.play).toHaveBeenCalledOnce();
    expect((await record())?.session.factIndex).toBe(0);
  });

  it.each(["dropped", "closed"] as const)("R-TEL-26, R-TEL-27: a %s stream releases pending grading immediately", async (event) => {
    const { call, line, finish, record } = await pendingAnswer();
    call[event]();
    await vi.advanceTimersByTimeAsync(0);
    expect(vi.getTimerCount()).toBe(0);
    expect((await record())?.outcome).toBe(event === "closed" ? "not_finished" : "active");
    finish();
    await call.idle();
    expect(line.play).toHaveBeenCalledOnce();
    expect(line.hangup).not.toHaveBeenCalled();
  });
});
