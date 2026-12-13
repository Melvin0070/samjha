import { describe, expect, it } from "vitest";
import { DEFAULT_FLOW, flow, startFlow, type FlowEffect, type FlowEvent, type FlowState } from "./call-flow";

function run(events: FlowEvent[], from: FlowState = startFlow()): { state: FlowState; effects: FlowEffect[] } {
  let state = from;
  const effects: FlowEffect[] = [];
  for (const event of events) {
    const next = flow(state, event);
    state = next.state;
    effects.push(...next.effects);
  }
  return { state, effects };
}

const say = (atMs: number, durationMs = 5000, closing = false): FlowEvent => ({ type: "say", atMs, durationMs, closing });
const tick = (atMs: number, quietMs = 0): FlowEvent => ({ type: "tick", atMs, quietMs });
const types = (effects: FlowEffect[]): string[] => effects.map((e) => e.type);

describe("the call flow", () => {
  it("R-TEL-8: an acknowledgement for an older line is ignored, so an answer is never taken against a stale question", () => {
    const { state } = run([say(0), say(1000), { type: "played", atMs: 1200, generation: 1 }]);
    expect(state.phase).toBe("speaking");
    expect(run([{ type: "played", atMs: 6000, generation: 2 }], state).state.phase).toBe("listening");
  });

  it("R-TEL-13: a carrier that never acknowledges a line does not stall the call", () => {
    const early = run([say(0, 5000), tick(5000 + DEFAULT_FLOW.ackGraceMs - 20)]);
    expect(early.state.phase).toBe("speaking");
    expect(run([tick(5000 + DEFAULT_FLOW.ackGraceMs)], early.state).state.phase).toBe("listening");
  });

  it("R-TEL-9: speech still going after 160 ms stops the line; speech that has already gone quiet does not", () => {
    const stopped = run([say(0), { type: "speech_start", atMs: 1000 }, tick(1100), tick(1160)]);
    expect(types(stopped.effects)).toEqual(["play", "clear"]);
    expect(stopped.state).toMatchObject({ phase: "listening", overSamjha: true });
    const cough = run([say(0), { type: "speech_start", atMs: 1000 }, tick(1200, 80), tick(1400, 280), { type: "speech_end", atMs: 1120 }]);
    expect(types(cough.effects)).toEqual(["play"]);
    expect(cough.state).toMatchObject({ phase: "speaking", speechStartMs: null });
  });

  it("R-TEL-9: a sound in the first moments of a line does not stop it", () => {
    const { effects, state } = run([say(0), { type: "speech_start", atMs: 60 }, tick(300), tick(500)]);
    expect(types(effects)).toEqual(["play"]);
    expect(run([tick(DEFAULT_FLOW.bargeHoldMs)], state).effects).toEqual([{ type: "clear" }]);
  });

  it("R-TEL-9: the last line of a call cannot be interrupted, and ends the call when it has played", () => {
    const { state, effects } = run([say(0, 3000, true), { type: "speech_start", atMs: 500 }, tick(900), { type: "played", atMs: 3000, generation: 1 }]);
    expect(types(effects)).toEqual(["play", "seal", "hangup"]);
    expect(state).toMatchObject({ phase: "ended", endReason: "finished" });
  });

  it("R-TEL-10: speech that began under the line and goes on after it is hers, and the judge is told it overlapped", () => {
    const { effects } = run([say(0, 2000), { type: "speech_start", atMs: 1900 }, { type: "played", atMs: 2000, generation: 1 }, { type: "speech_end", atMs: 3500 }]);
    expect(effects.at(-1)).toEqual({ type: "grade", fromMs: 1900 - DEFAULT_FLOW.preRollMs, toMs: 3500, overSamjha: true });
  });

  it("R-TEL-10: speech that had already stopped when the line stopped is not graded, though its end is reported late", () => {
    const { state, effects } = run([say(0, 2000), { type: "speech_start", atMs: 1400 }, { type: "played", atMs: 2000, generation: 1 }, { type: "speech_end", atMs: 1900 }]);
    expect(types(effects)).toEqual(["play"]);
    expect(state).toMatchObject({ phase: "listening", speechStartMs: null, overSamjha: false });
  });

  it("R-TEL-11: a silence is handed to the judge as a silence; an answer in between starts the count again", () => {
    const listening = run([say(0, 1000), { type: "played", atMs: 1000, generation: 1 }]).state;
    const quiet = run([tick(1000 + DEFAULT_FLOW.silenceMs)], listening);
    expect(quiet.effects).toEqual([{ type: "grade", fromMs: 8000, toMs: 8000, overSamjha: false }]);
    expect(quiet.state.silences).toBe(1);
    const answered = run([say(8100, 500), { type: "played", atMs: 8600, generation: 2 }, { type: "speech_start", atMs: 9000 }, { type: "speech_end", atMs: 10_000 }], quiet.state);
    expect(answered.state.silences).toBe(0);
  });

  it("R-TEL-7: an answer that never stops is cut, so one turn cannot hold the call", () => {
    const listening = run([say(0, 1000), { type: "played", atMs: 1000, generation: 1 }, { type: "speech_start", atMs: 1500 }]).state;
    const cut = run([tick(1500 + DEFAULT_FLOW.maxAnswerMs)], listening);
    expect(cut.effects[0]).toMatchObject({ type: "grade", toMs: 1500 + DEFAULT_FLOW.maxAnswerMs });
    expect(cut.state.phase).toBe("grading");
  });

  it("R-TEL-12, R-TEL-17: keys do nothing while the judge is thinking, and nothing happens after the end", () => {
    const grading = run([say(0, 1000), { type: "played", atMs: 1000, generation: 1 }, { type: "speech_start", atMs: 1500 }, { type: "speech_end", atMs: 2500 }]).state;
    expect(run([{ type: "key", atMs: 2600, digit: "1" }], grading).effects).toEqual([]);
    const ended = run([{ type: "hangup", atMs: 2700 }], grading);
    expect(ended.effects).toEqual([{ type: "seal", reason: "hung_up" }]);
    expect(run([say(2800), { type: "key", atMs: 2900, digit: "0" }, { type: "hangup", atMs: 3000 }], ended.state).effects).toEqual([]);
  });

  it("R-TEL-30: zero requests a person once even while the judge is thinking", () => {
    const grading = run([say(0, 1000), { type: "played", atMs: 1000, generation: 1 }, { type: "speech_start", atMs: 1500 }, { type: "speech_end", atMs: 2500 }]).state;
    const first = run([{ type: "key", atMs: 2600, digit: "0" }], grading);
    expect(first.effects).toEqual([{ type: "clear" }, { type: "person", reason: "asked_for_person" }]);
    expect(run([{ type: "key", atMs: 2700, digit: "0" }], first.state).effects).toEqual([]);
  });
});
