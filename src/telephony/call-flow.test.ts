import { describe, expect, it } from "vitest";
import { SEED_LOAN } from "@/core/loan";
import { createSession } from "@/core/session";
import type { SayItem, StepResult } from "@/core/types";
import {
  BARGE_CONFIRM_MS,
  type CallEffect,
  type CallEvent,
  type CallState,
  createCall,
  MAX_SILENCES,
  SILENCE_MS,
  step,
} from "./call-flow";

const TS = "2026-12-13T00:00:00.000Z";

function opening(): StepResult {
  return createSession(SEED_LOAN, "hi", "call-test", TS);
}

/** Runs events in order and returns the last state and every effect. */
function run(state: CallState, events: CallEvent[]): { state: CallState; effects: CallEffect[] } {
  let current = state;
  const effects: CallEffect[] = [];
  for (const event of events) {
    const next = step(current, event);
    current = next.state;
    effects.push(...next.effects);
  }
  return { state: current, effects };
}

function lastPlay(effects: CallEffect[]): Extract<CallEffect, { type: "play" }> {
  const plays = effects.filter((e): e is Extract<CallEffect, { type: "play" }> => e.type === "play");
  const last = plays.at(-1);
  if (!last) {
    throw new Error("nothing played");
  }
  return last;
}

/** A call whose opening lines have played to the end: she is being listened to. */
function listening(): CallState {
  const opened = step(createCall(opening()), { type: "opened", atMs: 0 });
  const checkpoint = lastPlay(opened.effects).checkpoint;
  return step(opened.state, { type: "played", name: checkpoint, atMs: 5000 }).state;
}

/** A call in the middle of Samjha's line. */
function speaking(): CallState {
  return step(createCall(opening()), { type: "opened", atMs: 0 }).state;
}

function gradeOf(effects: CallEffect[]): Extract<CallEffect, { type: "grade" }> | undefined {
  return effects.find((e): e is Extract<CallEffect, { type: "grade" }> => e.type === "grade");
}

describe("the check on a call", () => {
  it("R-TEL-7: the opening lines play, then her answer is cut and sent to the one judge", () => {
    const start = createCall(opening());
    const opened = step(start, { type: "opened", atMs: 0 });
    expect(lastPlay(opened.effects).items).toEqual(start.saying);
    const { effects } = run(listening(), [
      { type: "speech_start", atMs: 6000 },
      { type: "speech_end", atMs: 7500 },
    ]);
    expect(gradeOf(effects)).toMatchObject({ fromMs: 5800, toMs: 7500, overSamjha: false });
  });

  it("R-TEL-7: a passed check plays its last lines and then hangs up", () => {
    const asked = run(listening(), [
      { type: "speech_start", atMs: 6000 },
      { type: "speech_end", atMs: 7000 },
    ]);
    const grade = gradeOf(asked.effects);
    const passed: StepResult = {
      state: { ...asked.state.session, status: "passed" },
      say: [{ kind: "fixed", lineId: "all_passed" }],
      officerNote: null,
    };
    const graded = step(asked.state, { type: "graded", id: grade?.id ?? "", result: passed, atMs: 8000 });
    expect(lastPlay(graded.effects).items).toEqual(passed.say);
    expect(graded.state.phase).toBe("closing");
    const done = step(graded.state, { type: "played", name: lastPlay(graded.effects).checkpoint, atMs: 9000 });
    expect(done.effects).toEqual([{ type: "hangup", reason: "finished" }]);
  });

  it("R-TEL-7: a stream resumed while the last lines played plays them again and hangs up, never asking again", () => {
    const asked = run(listening(), [
      { type: "speech_start", atMs: 6000 },
      { type: "speech_end", atMs: 7000 },
    ]);
    const passed: StepResult = {
      state: { ...asked.state.session, status: "passed" },
      say: [{ kind: "fixed", lineId: "all_passed" }],
      officerNote: null,
    };
    const graded = step(asked.state, { type: "graded", id: gradeOf(asked.effects)?.id ?? "", result: passed, atMs: 8000 });
    const resumed: CallState = { ...graded.state, phase: "idle", checkpoint: null };
    const opened = step(resumed, { type: "opened", atMs: 0 });
    expect(opened.state.phase).toBe("closing");
    expect(lastPlay(opened.effects).items).toEqual(passed.say);
    const done = step(opened.state, { type: "played", name: lastPlay(opened.effects).checkpoint, atMs: 3000 });
    expect(done.effects).toEqual([{ type: "hangup", reason: "finished" }]);
  });

  it("R-TEL-7: speech that starts again while the judge works is cut from where her answer first began", () => {
    const asked = run(speaking(), [
      { type: "played", name: speaking().checkpoint ?? "", atMs: 900 },
      { type: "speech_start", atMs: 6000 },
      { type: "speech_end", atMs: 6800 },
      { type: "speech_start", atMs: 7200 },
      { type: "speech_end", atMs: 8500 },
    ]);
    const grades = asked.effects.filter((e) => e.type === "grade");
    expect(grades).toHaveLength(2);
    expect(grades[1]).toMatchObject({ fromMs: 5800, toMs: 8500 });
  });

  it("R-TEL-7: a second explanation from the judge is played and then listened for", () => {
    const asked = run(listening(), [
      { type: "speech_start", atMs: 6000 },
      { type: "speech_end", atMs: 7000 },
    ]);
    const again: SayItem[] = [{ kind: "reexplain", factId: "cash_in_hand", attempt: 1, owed: [] }];
    const result: StepResult = { state: asked.state.session, say: again, officerNote: null };
    const graded = step(asked.state, { type: "graded", id: gradeOf(asked.effects)?.id ?? "", result, atMs: 8000 });
    expect(graded.effects[0]).toEqual({ type: "save" });
    expect(lastPlay(graded.effects).items).toEqual(again);
    const heard = step(graded.state, { type: "played", name: lastPlay(graded.effects).checkpoint, atMs: 12_000 });
    expect(heard.state.phase).toBe("listening");
  });

  it("R-TEL-9: her speech over Samjha's line clears it within 300 ms of her first sound", () => {
    const state = speaking();
    const started = step(state, { type: "speech_start", atMs: 1000 });
    const timer = started.effects.find((e) => e.type === "timer");
    expect(timer).toMatchObject({ afterMs: BARGE_CONFIRM_MS });
    // The detector says "start" 100 ms after her first sound; the timer fires 200 ms later.
    const fired = step(started.state, { type: "timer", id: (timer as { id: string }).id, atMs: 1300 });
    expect(fired.effects).toEqual([{ type: "clear" }]);
    expect(fired.state.phase).toBe("listening");
  });

  it("R-TEL-9: a stop word clears the line at once, a backchannel never does", () => {
    const stopped = run(speaking(), [
      { type: "speech_start", atMs: 1000 },
      { type: "partial", text: "रुको", atMs: 1050 },
    ]);
    expect(stopped.effects).toContainEqual({ type: "clear" });
    const nodding = run(speaking(), [
      { type: "speech_start", atMs: 1000 },
      { type: "partial", text: "हाँ", atMs: 1050 },
    ]);
    const timer = nodding.effects.find((e) => e.type === "timer") as { id: string };
    const later = step(nodding.state, { type: "timer", id: timer.id, atMs: 1200 });
    expect([...nodding.effects, ...later.effects]).not.toContainEqual({ type: "clear" });
    expect(later.state.phase).toBe("speaking");
  });

  it("R-TEL-9: a cough shorter than the barge time does not end the line", () => {
    const coughed = run(speaking(), [
      { type: "speech_start", atMs: 1000 },
      { type: "speech_end", atMs: 1150 },
    ]);
    const timer = coughed.effects.find((e) => e.type === "timer") as { id: string };
    const fired = step(coughed.state, { type: "timer", id: timer.id, atMs: 1200 });
    expect(fired.effects).toEqual([]);
    expect(fired.state.phase).toBe("speaking");
    expect(gradeOf(coughed.effects)).toBeUndefined();
  });

  it("R-TEL-10: speech wholly over Samjha's line is not graded, speech that goes on after it is", () => {
    const over = run(speaking(), [
      { type: "speech_start", atMs: 1000 },
      { type: "speech_end", atMs: 1180 },
    ]);
    expect(gradeOf(over.effects)).toBeUndefined();
    const started = step(speaking(), { type: "speech_start", atMs: 1000 });
    const timer = started.effects.find((e) => e.type === "timer") as { id: string };
    const after = run(started.state, [
      { type: "timer", id: timer.id, atMs: 1200 },
      { type: "speech_end", atMs: 2500 },
    ]);
    expect(gradeOf(after.effects)).toMatchObject({ toMs: 2500, overSamjha: true });
  });

  it("R-TEL-11: silence after a question is asked again, not counted, and three end the call politely", () => {
    let state = listening();
    const facts = JSON.stringify(state.session.facts);
    const effects: CallEffect[] = [];
    for (let i = 0; i < MAX_SILENCES; i += 1) {
      const fired = step(state, { type: "timer", id: state.timerId ?? "", atMs: (i + 1) * SILENCE_MS });
      effects.push(...fired.effects);
      state = fired.state;
      if (i < MAX_SILENCES - 1) {
        expect(lastPlay(fired.effects).items.at(-1)).toEqual({ kind: "fixed", lineId: "ask.cash_in_hand" });
        state = step(state, { type: "played", name: state.checkpoint ?? "", atMs: 0 }).state;
      }
    }
    expect(JSON.stringify(state.session.facts)).toBe(facts);
    expect(state.phase).toBe("closing");
    expect(state.endReason).toBe("silence");
    const done = step(state, { type: "played", name: state.checkpoint ?? "", atMs: 0 });
    expect(done.effects).toEqual([{ type: "hangup", reason: "silence" }]);
  });

  it("R-TEL-12: keys repeat the question or the explanation, or ask for a person, and never answer", () => {
    const state = listening();
    const one = step(state, { type: "key", digit: "1", atMs: 6000 });
    expect(lastPlay(one.effects).items).toEqual([{ kind: "fixed", lineId: "ask.cash_in_hand" }]);
    const two = step(state, { type: "key", digit: "2", atMs: 6000 });
    expect(lastPlay(two.effects).items[0]).toEqual({ kind: "fixed", lineId: "explain.cash_in_hand" });
    const zero = step(state, { type: "key", digit: "0", atMs: 6000 });
    expect(zero.state.endReason).toBe("person");
    for (const digit of ["1", "2", "0", "5", "#"]) {
      const pressed = step(state, { type: "key", digit, atMs: 6000 });
      expect(gradeOf(pressed.effects)).toBeUndefined();
      expect(pressed.state.session).toBe(state.session);
    }
  });

  it("R-TEL-7: a hang-up while her answer is with the judge passes nothing", () => {
    const asked = run(listening(), [
      { type: "speech_start", atMs: 6000 },
      { type: "speech_end", atMs: 7000 },
    ]);
    const hung = step(asked.state, { type: "closed", atMs: 7100 });
    expect(hung.state.phase).toBe("ended");
    const passed: StepResult = { state: { ...asked.state.session, status: "passed" }, say: [], officerNote: null };
    const late = step(hung.state, { type: "graded", id: gradeOf(asked.effects)?.id ?? "", result: passed, atMs: 8000 });
    expect(late.state.session.status).toBe("active");
    expect(late.effects).toEqual([]);
  });
});
