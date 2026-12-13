import { afterEach, describe, expect, it, vi } from "vitest";
import { SEED_LOAN } from "@/core/loan";
import { needText, SEED_HOUSEHOLD } from "@/core/need";
import type { Lang } from "@/core/types";
import { FRAME_SAMPLES, mulawEncode, MULAW_SILENCE } from "./audio";
import { CALLBACK_UNAVAILABLE_LINE } from "./callback-unavailable";
import { lineClip } from "./clips";
import { NOTICE_LINE } from "./notice";
import { PrivateCheckCall, type PrivateOutcome } from "./private-check-call";

const MARKER = Uint8Array.of(1, 2, 3);
const WAVE = mulawEncode(Int16Array.from({ length: FRAME_SAMPLES }, (__, i) => i % 2 ? -6000 : 6000));
const SILENCE = new Uint8Array(FRAME_SAMPLES).fill(MULAW_SILENCE);
const household = needText("hi", SEED_LOAN, "householdTotal", null, SEED_HOUSEHOLD);

function fixture(readings: readonly (readonly string[])[] = []) {
  const line = { play: vi.fn(), clear: vi.fn(), hangup: vi.fn() };
  const speak = vi.fn<(text: string, lang: Lang) => Promise<Uint8Array | null>>(async () => MARKER);
  const queue = [...readings];
  const hear = vi.fn<(clip: Blob, lang: Lang) => Promise<readonly string[]>>(async () => queue.shift() ?? []);
  const finish = vi.fn<(outcome: PrivateOutcome) => Promise<void>>(async () => undefined);
  const call = new PrivateCheckCall({ lang: "hi", line, speak, hear, finish });
  const ack = () => call.played(line.play.mock.lastCall?.[1]);
  async function start(): Promise<void> {
    await call.start();
    ack();
    await call.idle();
  }
  function voice(): void {
    for (let i = 0; i < 15; i++) call.media(SILENCE);
    for (let i = 0; i < 15; i++) call.media(WAVE);
    for (let i = 0; i < 25; i++) call.media(SILENCE);
  }
  async function answer(): Promise<void> {
    ack();
    voice();
    await call.idle();
  }
  return { call, line, speak, hear, finish, ack, start, voice, answer };
}

afterEach(() => vi.useRealTimers());

describe("the private demonstration call", () => {
  it("R-TEL-34: only three affirmative checks let the guarded voice state the seed amount", async () => {
    const f = fixture([["हाँ", "yes"], ["हाँ जी", "हां"], ["हाँ", "हँ"], ["1520 रुपये", "पंद्रह सौ बीस"]]);
    await f.start();
    expect(f.line.play.mock.calls[0][0]).toEqual(lineClip("hi", NOTICE_LINE));
    expect(f.speak).not.toHaveBeenCalledWith(household, "hi");
    await f.answer();
    expect(f.speak).not.toHaveBeenCalledWith(household, "hi");
    await f.answer();
    expect(f.speak).not.toHaveBeenCalledWith(household, "hi");
    await f.answer();
    expect(f.speak).toHaveBeenLastCalledWith(household, "hi");
    expect(f.finish).not.toHaveBeenCalled();
    await f.answer();
    expect(f.finish.mock.calls).toEqual([[{ result: "confirmed" }]]);
    f.ack();
    expect(f.line.hangup).toHaveBeenCalledOnce();
  });

  it.each([
    { readings: ["yes", "no"] }, { readings: ["yes my husband is here", "yes"] },
    { readings: ["हाँ?", "हाँ"] }, { readings: ["yes"] }, { readings: ["yes", "yes", "no"] }, { readings: [] },
  ])(
    "R-TEL-34: a privacy answer without exactly two plain affirmatives triggers a referral ($readings)", async ({ readings }) => {
      const f = fixture([readings]);
      await f.start();
      await f.answer();
      expect(f.finish.mock.calls).toEqual([[{ result: "referred", step: "privacy" }]]);
      expect(f.speak).not.toHaveBeenCalledWith(household, "hi");
      f.ack();
    },
  );

  it("R-TEL-34: reports an unverified payment answer at its step, with no raw answer in the outcome", async () => {
    const f = fixture([["yes", "yes"], ["yes", "yes"], ["no", "someone asked for 500"]]);
    await f.start();
    await f.answer();
    await f.answer();
    await f.answer();
    expect(f.finish.mock.calls).toEqual([[{ result: "referred", step: "no_extra_fee" }]]);
    expect(f.speak).not.toHaveBeenCalledWith(household, "hi");
    f.ack();
  });

  it("R-TEL-34: only the current playback acknowledgement opens the mic", async () => {
    vi.useFakeTimers();
    const f = fixture([["yes", "yes"]]);
    await f.start();
    f.call.played(f.line.play.mock.calls[0][1]);
    f.voice();
    expect(f.hear).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(30_000);
    await f.call.idle();
    expect(f.finish.mock.calls).toEqual([[{ result: "referred", step: "privacy" }]]);
    expect(f.speak).not.toHaveBeenCalledWith(household, "hi");
  });

  it("R-TEL-34: residual playback after the mark is not an affirmation", async () => {
    const f = fixture([["yes", "yes"]]);
    await f.start();
    f.ack();
    for (let i = 0; i < 10; i++) f.call.media(WAVE);
    for (let i = 0; i < 25; i++) f.call.media(SILENCE);
    await f.call.idle();
    expect(f.hear).not.toHaveBeenCalled();
    f.voice();
    await f.call.idle();
    expect(f.hear).toHaveBeenCalledOnce();
    expect(f.speak).toHaveBeenLastCalledWith(needText("hi", SEED_LOAN, "stillWants"), "hi");
    await f.call.dropped();
  });

  it("R-TEL-34: two figures or a negated correct figure cannot confirm the household amount", async () => {
    const f = fixture([["yes", "yes"], ["yes", "yes"], ["yes", "yes"], ["1520 नहीं", "1520 या 1600"]]);
    await f.start();
    for (let i = 0; i < 4; i++) await f.answer();
    expect(f.finish.mock.calls).toEqual([[{ result: "referred", step: "household_total" }]]);
    f.ack();
  });

  it("R-TEL-34: dropping a stream while recognition is pending seals once and emits no further audio", async () => {
    const f = fixture();
    const pending = Promise.withResolvers<readonly string[]>();
    f.hear.mockReturnValueOnce(pending.promise);
    await f.start();
    f.ack();
    f.voice();
    await Promise.resolve();
    await f.call.dropped();
    pending.resolve(["yes", "yes"]);
    await f.call.idle();
    f.call.closed();
    await f.call.start();
    expect(f.finish.mock.calls).toEqual([[{ result: "referred", step: "privacy" }]]);
    expect(f.line.play).toHaveBeenCalledTimes(2);
    expect(f.call.phase).toBe("ended");
  });

  it("R-TEL-34: zero uses the branch contact recording if the referral cannot be confirmed", async () => {
    const f = fixture();
    f.finish.mockRejectedValueOnce(new Error("store unavailable"));
    await f.start();
    f.call.key("0");
    await f.call.idle();
    expect(f.finish.mock.calls).toEqual([[{ result: "referred", step: "privacy" }]]);
    expect(f.line.play.mock.lastCall?.[0]).toEqual(lineClip("hi", CALLBACK_UNAVAILABLE_LINE));
    f.ack();
    expect(f.line.hangup).toHaveBeenCalledOnce();
  });
});
