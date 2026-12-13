// The call's turn-taking, as a reducer: a call state and an event give a new
// state and the effects to carry out. Pure: no clock, no network. Time arrives
// inside events, and the socket handler (or the simulator) does the effects.
// Nothing is graded here: a "grade" effect asks the handler to cut her clip and
// hand it to gradeTurn, and the result comes back as a "graded" event (R-TEL-1).

import { FACT_ORDER, type FactId, type SayItem, type SessionState, type StepResult } from "@/core/types";
import { classifyOverlap } from "./barge";

/** No speech this long after a question is a silence (R-TEL-11). */
export const SILENCE_MS = 8000;
/** Three silences in a row end the call (R-TEL-11). */
export const MAX_SILENCES = 3;
/**
 * Her speech over Samjha's line must last this much longer after the detector
 * opens before the line is cleared. The detector opens after 100 ms, so the
 * line stops within 300 ms of her first sound (R-TEL-9).
 */
export const BARGE_CONFIRM_MS = 200;
/** Her clip starts this far before the detector said speech started, so the first syllable is kept. */
export const PRE_ROLL_MS = 200;

/** Keys on the keypad. They never answer a question (R-TEL-12). */
export const KEY_REPEAT_QUESTION = "1";
export const KEY_REPEAT_EXPLANATION = "2";
export const KEY_PERSON = "0";

export type CallPhase =
  /** Stream not open yet. */
  | "idle"
  /** Samjha's lines are playing; waiting for their checkpoint. */
  | "speaking"
  /** Waiting for her answer. */
  | "listening"
  /** Her answer is with the judge. */
  | "grading"
  /** The last lines are playing; the call hangs up when they end. */
  | "closing"
  | "ended";

export type EndReason = "finished" | "silence" | "person" | "hangup";

export interface CallState {
  phase: CallPhase;
  session: SessionState;
  /** Lines of the turn now playing, and the last question, for a repeat. */
  saying: SayItem[];
  /** Name of the checkpoint that ends the lines now playing. */
  checkpoint: string | null;
  /** Counter for checkpoint, timer and grade ids, so a stale one is dropped. */
  seq: number;
  /** Id of the live silence or barge timer, if any. */
  timerId: string | null;
  /** Id of the grade in flight, if any. */
  gradeId: string | null;
  /** Silences in a row after a question. */
  silences: number;
  /** Where her current speech began on the call's audio clock, or null when she is quiet. */
  speechFromMs: number | null;
  /** Her current speech began while Samjha was speaking. */
  overlapped: boolean;
  /** Samjha's line was cleared because she spoke over it. */
  barged: boolean;
  endReason: EndReason | null;
}

export type CallEvent =
  | { type: "opened"; atMs: number }
  /** From the speech detector. `atMs` is where her speech began. */
  | { type: "speech_start"; atMs: number }
  /** From the speech detector. `atMs` is where the quiet after her speech began. */
  | { type: "speech_end"; atMs: number }
  /** Words heard so far while she speaks over Samjha, if a streaming recogniser is on. */
  | { type: "partial"; text: string; atMs: number }
  /** The carrier played the checkpoint of this name. */
  | { type: "played"; name: string; atMs: number }
  | { type: "key"; digit: string; atMs: number }
  | { type: "timer"; id: string; atMs: number }
  /** The judge's answer to a "grade" effect. */
  | { type: "graded"; id: string; result: StepResult; atMs: number }
  /** The judge refused (no key, provider down). Asked again, not counted. */
  | { type: "grade_failed"; id: string; atMs: number }
  /** She hung up, or the stream closed for good. */
  | { type: "closed"; atMs: number };

export type CallEffect =
  /** Send these lines, then a checkpoint of this name. */
  | { type: "play"; items: SayItem[]; checkpoint: string }
  /** Empty the carrier's playback buffer. */
  | { type: "clear" }
  /**
   * Cut her clip [fromMs, toMs) from the line audio, convert it, and send it to
   * gradeTurn with channel "phone". Reply with "graded" or "grade_failed" carrying `id`.
   */
  | { type: "grade"; id: string; fromMs: number; toMs: number; overSamjha: boolean }
  /** Fire a "timer" event with this id after `afterMs`. A later timer replaces it. */
  | { type: "timer"; id: string; afterMs: number }
  /** Save the call and its session to the store. */
  | { type: "save" }
  | { type: "hangup"; reason: EndReason };

export interface CallStep {
  state: CallState;
  effects: CallEffect[];
}

/** A call around a session made by createSession; `opening` is that result's lines. */
export function createCall(opening: StepResult): CallState {
  return {
    phase: "idle",
    session: opening.state,
    saying: opening.say,
    checkpoint: null,
    seq: 0,
    timerId: null,
    gradeId: null,
    silences: 0,
    speechFromMs: null,
    overlapped: false,
    barged: false,
    endReason: null,
  };
}

function currentFact(session: SessionState): FactId {
  return FACT_ORDER[Math.min(session.factIndex, FACT_ORDER.length - 1)] as FactId;
}

const fixed = (lineId: string): SayItem => ({ kind: "fixed", lineId });

function play(state: CallState, items: SayItem[], phase: "speaking" | "closing"): CallStep {
  const seq = state.seq + 1;
  const checkpoint = `line-${seq}`;
  return {
    state: { ...state, phase, saying: items, checkpoint, seq, timerId: null, gradeId: null, barged: false },
    effects: [{ type: "play", items, checkpoint }],
  };
}

function listen(state: CallState): CallStep {
  const seq = state.seq + 1;
  const timerId = `silence-${seq}`;
  return {
    state: { ...state, phase: "listening", seq, timerId, checkpoint: null },
    effects: [{ type: "timer", id: timerId, afterMs: SILENCE_MS }],
  };
}

function end(state: CallState, reason: EndReason, lines: SayItem[]): CallStep {
  const closing = play({ ...state, endReason: reason }, lines, "closing");
  return { state: closing.state, effects: [...closing.effects, { type: "save" }] };
}

function sendToJudge(state: CallState, toMs: number): CallStep {
  const fromMs = Math.max(0, (state.speechFromMs ?? toMs) - PRE_ROLL_MS);
  const seq = state.seq + 1;
  const id = `grade-${seq}`;
  return {
    state: { ...state, phase: "grading", seq, gradeId: id, timerId: null },
    effects: [{ type: "grade", id, fromMs, toMs, overSamjha: state.overlapped }],
  };
}

/** Stops Samjha's line because she spoke over it (R-TEL-9). */
function barge(state: CallState): CallStep {
  return {
    state: { ...state, phase: "listening", checkpoint: null, timerId: null, barged: true },
    effects: [{ type: "clear" }],
  };
}

function onSpeechStart(state: CallState, atMs: number): CallStep {
  if (state.phase === "speaking") {
    const seq = state.seq + 1;
    const timerId = `barge-${seq}`;
    return {
      state: { ...state, seq, timerId, speechFromMs: atMs, overlapped: true },
      effects: [{ type: "timer", id: timerId, afterMs: BARGE_CONFIRM_MS }],
    };
  }
  if (state.phase === "listening") {
    return { state: { ...state, timerId: null, speechFromMs: atMs, overlapped: state.barged }, effects: [] };
  }
  if (state.phase === "grading") {
    // She started again before the judge answered: drop that grade and hear all of it, from where it began.
    return { state: { ...state, phase: "listening", gradeId: null, speechFromMs: state.speechFromMs ?? atMs }, effects: [] };
  }
  return { state, effects: [] };
}

function onSpeechEnd(state: CallState, atMs: number): CallStep {
  if (state.phase === "speaking") {
    // Short sound or speech wholly over the line: the line goes on, nothing is graded (R-TEL-9, R-TEL-10).
    return { state: { ...state, timerId: null, speechFromMs: null, overlapped: false }, effects: [] };
  }
  if (state.phase === "listening" && state.speechFromMs !== null) {
    return sendToJudge(state, atMs);
  }
  return { state, effects: [] };
}

function onPartial(state: CallState, text: string): CallStep {
  if (state.phase !== "speaking" || state.speechFromMs === null) {
    return { state, effects: [] };
  }
  const kind = classifyOverlap(text);
  if (kind === "stop") {
    return barge(state);
  }
  if (kind === "backchannel") {
    // "हाँ", "हम्म" while she listens: never an interruption.
    return { state: { ...state, timerId: null, speechFromMs: null, overlapped: false }, effects: [] };
  }
  return { state, effects: [] };
}

function onTimer(state: CallState, id: string): CallStep {
  if (id !== state.timerId) {
    return { state, effects: [] };
  }
  if (id.startsWith("barge-")) {
    return barge(state);
  }
  // A silence after a question: asked again, not counted against the fact (R-TEL-11, R-FAIL-2).
  const silences = state.silences + 1;
  if (silences >= MAX_SILENCES) {
    return end({ ...state, silences }, "silence", [fixed("branch_review")]);
  }
  return play({ ...state, silences }, [fixed("ask_again"), fixed(`ask.${currentFact(state.session)}`)], "speaking");
}

function onKey(state: CallState, digit: string): CallStep {
  if (state.phase === "closing" || state.phase === "ended" || state.phase === "idle") {
    return { state, effects: [] };
  }
  const fact = currentFact(state.session);
  const cleared = state.phase === "speaking" ? [{ type: "clear" } as const] : [];
  let next: CallStep;
  if (digit === KEY_REPEAT_QUESTION) {
    next = play(state, [fixed(`ask.${fact}`)], "speaking");
  } else if (digit === KEY_REPEAT_EXPLANATION) {
    next = play(state, [fixed(`explain.${fact}`), fixed(`ask.${fact}`)], "speaking");
  } else if (digit === KEY_PERSON) {
    next = end(state, "person", [fixed("branch_review")]);
  } else {
    return { state, effects: [] };
  }
  return { state: { ...next.state, speechFromMs: null, overlapped: false }, effects: [...cleared, ...next.effects] };
}

function onGraded(state: CallState, id: string, result: StepResult): CallStep {
  if (state.phase !== "grading" || id !== state.gradeId) {
    return { state, effects: [] };
  }
  const next = { ...state, session: result.state, silences: 0, speechFromMs: null, overlapped: false };
  if (result.state.status !== "active") {
    return end(next, "finished", result.say);
  }
  const playing = play(next, result.say, "speaking");
  return { state: playing.state, effects: [{ type: "save" }, ...playing.effects] };
}

export function step(state: CallState, event: CallEvent): CallStep {
  if (state.phase === "ended") {
    return { state, effects: [] };
  }
  switch (event.type) {
    case "opened":
      if (state.phase !== "idle") {
        return { state, effects: [] };
      }
      // A stream resumed while the last lines played: they play again, then the call hangs up.
      return play(state, state.saying, state.endReason === null ? "speaking" : "closing");
    case "speech_start":
      return onSpeechStart(state, event.atMs);
    case "speech_end":
      return onSpeechEnd(state, event.atMs);
    case "partial":
      return onPartial(state, event.text);
    case "played":
      if (event.name !== state.checkpoint) {
        return { state, effects: [] };
      }
      if (state.phase === "closing") {
        return {
          state: { ...state, phase: "ended", checkpoint: null },
          effects: [{ type: "hangup", reason: state.endReason ?? "finished" }],
        };
      }
      return state.phase === "speaking" ? listen(state) : { state, effects: [] };
    case "key":
      return onKey(state, event.digit);
    case "timer":
      return onTimer(state, event.id);
    case "graded":
      return onGraded(state, event.id, event.result);
    case "grade_failed":
      if (state.phase !== "grading" || event.id !== state.gradeId) {
        return { state, effects: [] };
      }
      return play(
        { ...state, speechFromMs: null, overlapped: false },
        [fixed("say_again"), fixed(`ask.${currentFact(state.session)}`)],
        "speaking",
      );
    case "closed":
      // A hang-up passes nothing: an answer still with the judge is dropped (P-TEL-17 seals it).
      return {
        state: { ...state, phase: "ended", gradeId: null, timerId: null, endReason: state.endReason ?? "hangup" },
        effects: [{ type: "save" }],
      };
    default:
      return { state, effects: [] };
  }
}
