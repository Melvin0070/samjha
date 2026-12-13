import { afterEach, expect, it, vi } from "vitest";
import { InboundDemo } from "./inbound-demo";

afterEach(() => vi.useRealTimers());

function demo() {
  const line = { play: vi.fn(), clear: vi.fn(), hangup: vi.fn() };
  const complete = vi.fn(async () => undefined);
  const bookCallback = vi.fn(async () => undefined);
  const said = vi.fn();
  const call = new InboundDemo({ line, clip: () => Uint8Array.of(1), complete, bookCallback, said });
  return { call, line, complete, bookCallback, said };
}

it("R-TEL-29: when the caller listens without speaking or pressing a key, playback ends on its own", async () => {
  vi.useFakeTimers();
  const { call, line, complete, bookCallback } = demo();
  call.start();
  call.played(line.play.mock.calls[0][1]);
  expect(line.hangup).not.toHaveBeenCalled();
  await vi.runAllTimersAsync();
  expect(complete).toHaveBeenCalledOnce();
  expect(line.hangup).toHaveBeenCalledOnce();
  expect(line.play).toHaveBeenCalledOnce();
  expect(bookCallback).not.toHaveBeenCalled();
});

it("R-TEL-29, R-TEL-30: a delayed checkpoint cannot skip a requested recap or interrupt the callback confirmation", async () => {
  vi.useFakeTimers();
  const { call, line, complete, bookCallback } = demo();
  call.start();
  const openingMark = line.play.mock.calls[0][1];
  call.key("2");
  const recapMark = line.play.mock.calls[1][1];
  call.played(openingMark);
  call.key("0");
  call.key("0");
  await call.idle();
  const callbackMark = line.play.mock.calls[2][1];
  call.played(recapMark);
  expect(complete).not.toHaveBeenCalled();
  call.played(callbackMark);
  await call.idle();
  expect(bookCallback).toHaveBeenCalledOnce();
  expect(complete).toHaveBeenCalledOnce();
  expect(line.hangup).toHaveBeenCalledOnce();
});

it("R-TEL-30: two failed callback writes play branch contact instructions before ending", async () => {
  vi.useFakeTimers();
  const { call, line, bookCallback, complete, said } = demo();
  bookCallback.mockRejectedValue(new Error("store unavailable"));
  complete.mockRejectedValue(new Error("store unavailable"));
  call.start();
  call.key("0");
  await call.idle();

  expect(bookCallback).toHaveBeenCalledTimes(2);
  expect(said).toHaveBeenLastCalledWith(["callback_unavailable"]);
  expect(line.hangup).not.toHaveBeenCalled();
  call.played(line.play.mock.calls[1][1]);
  await call.idle();
  expect(line.hangup).toHaveBeenCalledOnce();
});
