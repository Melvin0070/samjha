// Whose turn it is on a call. Pure: every event carries the call's own audio
// clock, so a whole call runs in a test with no socket and no timer. It decides
// when Samjha stops, when her answer is cut and sent to the judge, and when the
// call ends. It never grades (R-TEL-1) and a key never passes a fact.

export type Phase = "speaking" | "listening" | "grading" | "ended";

export type EndReason = "finished" | "silence" | "asked_for_person" | "hung_up" | "no_answer_possible" | "media_timeout" | "grading_timeout" | "call_limit";

/** What a key may ask for; nothing else (a key never passes a fact). */
export type KeyAsk = "repeat" | "explain";

export interface FlowState {
  phase: Phase;
  /** Counts every line sent. An acknowledgement for an older line is ignored. */
  generation: number;
  /** The line being spoken ends the call when it finishes. */
  closing: boolean;
  readout: boolean;
  /** The start of the current line that she cannot stop: the notice every call opens with. */
  holdMs: number;
  /** When the current line began. */
  lineStartMs: number | null;
  /** When the current line should have finished, by our own count of what was sent. */
  playEndsAtMs: number | null;
  listenSinceMs: number | null;
  speechStartMs: number | null;
  /** Her speech began while Samjha was still speaking; the judge is told. */
  overSamjha: boolean;
  /** Silences in a row after a question. */
  silences: number;
  endReason: EndReason | null;
}

export type FlowEvent =
  /** The lines to speak are ready. `closing` lines end the call once heard. */
  | { type: "say"; atMs: number; durationMs: number; closing: boolean; holdMs?: number; readout?: boolean }
  /** The carrier played everything up to the mark of this generation. */
  | { type: "played"; atMs: number; generation: number }
  | { type: "speech_start"; atMs: number }
  | { type: "speech_end"; atMs: number }
  /** One per frame of line audio: the call's clock. `quietMs` is how long she has been quiet inside an open turn. */
  | { type: "tick"; atMs: number; quietMs: number }
  | { type: "key"; atMs: number; digit: string }
  /** The judge could not hear at all (no recogniser); the call cannot go on by voice. */
  | { type: "unheard"; atMs: number }
  | { type: "hangup"; atMs: number };

export type FlowEffect =
  | { type: "play"; generation: number }
  /** Stop what is playing now. */
  | { type: "clear" }
  /** Send this stretch of her audio to the judge. `fromMs === toMs` is a silence. */
  | { type: "grade"; fromMs: number; toMs: number; overSamjha: boolean }
  /** Say the last lines again, or the explanation of the term she is on. */
  | { type: "again"; ask: KeyAsk }
  | { type: "readout_done" }
  /** Say that a person will call, then end. */
  | { type: "person"; reason: EndReason }
  | { type: "hangup" }
  /** Write the outcome down; nothing passes after this. */
  | { type: "seal"; reason: EndReason };

export interface FlowOptions {
  /** R-TEL-9: speech this long over Samjha's line stops the line. With the detector's own 100 ms it stays under 300 ms. */
  bargeMs: number;
  /** R-TEL-11: quiet for this long after a question is a silence. */
  silenceMs: number;
  silencesToPerson: number;
  /** An answer is cut here however long she goes on, so one turn cannot hold the call. */
  maxAnswerMs: number;
  /** Kept before the detected start, where the first consonant usually is. */
  preRollMs: number;
  /** A gap this short inside her speech still counts as speaking, when deciding to stop the line. */
  bargeGapMs: number;
  /** A line cannot be stopped in its first moments. */
  bargeHoldMs: number;
  /** A carrier that never acknowledges must not stall the call. */
  ackGraceMs: number;
}

export const DEFAULT_FLOW: FlowOptions = {
  bargeMs: 160,
  silenceMs: 7000,
  silencesToPerson: 3,
  maxAnswerMs: 20_000,
  preRollMs: 240,
  bargeGapMs: 40,
  bargeHoldMs: 800,
  ackGraceMs: 1500,
};

export const KEY_REPEAT = "1";
export const KEY_EXPLAIN = "2";
export const KEY_PERSON = "0";

export interface Flowed {
  state: FlowState;
  effects: FlowEffect[];
}

/** `pendingEnd` is the reason a closing line was being spoken when the last stream dropped. */
export function startFlow(pendingEnd: EndReason | null = null): FlowState {
  return {
    phase: "grading",
    generation: 0,
    closing: false,
    readout: false,
    holdMs: 0,
    lineStartMs: null,
    playEndsAtMs: null,
    listenSinceMs: null,
    speechStartMs: null,
    overSamjha: false,
    silences: 0,
    endReason: pendingEnd,
  };
}

const same = (state: FlowState): Flowed => ({ state, effects: [] });

function onSay(state: FlowState, event: Extract<FlowEvent, { type: "say" }>): Flowed {
  const generation = state.generation + 1;
  return {
    state: {
      ...state,
      phase: "speaking",
      generation,
      closing: event.closing,
      readout: event.readout ?? false,
      // A hang-up during the last line is still a finished check.
      endReason: event.closing ? (state.endReason ?? "finished") : state.endReason,
      lineStartMs: event.atMs,
      holdMs: event.holdMs ?? 0,
      playEndsAtMs: event.atMs + event.durationMs,
      listenSinceMs: null,
      speechStartMs: null,
      overSamjha: false,
    },
    effects: [{ type: "play", generation }],
  };
}

function finishedSpeaking(state: FlowState, atMs: number): Flowed {
  if (state.closing) {
    const reason = state.endReason ?? "finished";
    return {
      state: { ...state, phase: "ended", endReason: reason, playEndsAtMs: null },
      effects: [{ type: "seal", reason }, { type: "hangup" }],
    };
  }
  if (state.readout) {
    return {
      state: { ...state, phase: "grading", readout: false, playEndsAtMs: null },
      effects: [{ type: "readout_done" }],
    };
  }
  // R-TEL-10: speech that began over the line and is still going is hers to finish.
  const overSamjha = state.speechStartMs !== null;
  return same({ ...state, phase: "listening", listenSinceMs: atMs, playEndsAtMs: null, overSamjha });
}

function toPerson(state: FlowState, reason: EndReason): Flowed {
  return {
    state: { ...state, phase: "grading", endReason: reason, speechStartMs: null },
    effects: [{ type: "clear" }, { type: "person", reason }],
  };
}

function cutAnswer(state: FlowState, endMs: number, options: FlowOptions): Flowed {
  const fromMs = Math.max(0, (state.speechStartMs ?? endMs) - options.preRollMs);
  return {
    state: { ...state, phase: "grading", speechStartMs: null, listenSinceMs: null, silences: 0 },
    effects: [{ type: "grade", fromMs, toMs: endMs, overSamjha: state.overSamjha }],
  };
}

function tickSpeaking(state: FlowState, atMs: number, quietMs: number, options: FlowOptions): Flowed {
  // R-TEL-9: she has to be making sound still. A cough is over by now and the line plays on.
  const stillSpeaking = quietMs <= options.bargeGapMs;
  const longEnough = state.speechStartMs !== null && atMs - state.speechStartMs >= options.bargeMs;
  // The click of a call connecting, or the tail of her last word, must not stop a line that has only just begun.
  const settled = state.lineStartMs !== null && atMs - state.lineStartMs >= Math.max(options.bargeHoldMs, state.holdMs);
  const bargedIn = !state.closing && !state.readout && longEnough && stillSpeaking && settled;
  if (bargedIn) {
    return {
      state: { ...state, phase: "listening", listenSinceMs: atMs, playEndsAtMs: null, overSamjha: true },
      effects: [{ type: "clear" }],
    };
  }
  const overdue = state.playEndsAtMs !== null && atMs >= state.playEndsAtMs + options.ackGraceMs;
  return overdue ? finishedSpeaking(state, atMs) : same(state);
}

function tickListening(state: FlowState, atMs: number, options: FlowOptions): Flowed {
  if (state.speechStartMs !== null) {
    return atMs - state.speechStartMs >= options.maxAnswerMs ? cutAnswer(state, atMs, options) : same(state);
  }
  if (state.listenSinceMs === null || atMs - state.listenSinceMs < options.silenceMs) {
    return same(state);
  }
  const silences = state.silences + 1;
  if (silences >= options.silencesToPerson) {
    return toPerson({ ...state, silences }, "silence");
  }
  // R-FAIL-2: the judge is handed the silence, so it is recorded and never counted.
  return {
    state: { ...state, phase: "grading", listenSinceMs: null, silences },
    effects: [{ type: "grade", fromMs: atMs, toMs: atMs, overSamjha: false }],
  };
}

function onKey(state: FlowState, digit: string): Flowed {
  if (state.closing || state.endReason !== null) {
    return same(state);
  }
  if (digit === KEY_PERSON) {
    return state.generation > 0 ? toPerson(state, "asked_for_person") : same(state);
  }
  if (state.readout || (state.phase !== "speaking" && state.phase !== "listening")) {
    return same(state);
  }
  if (digit !== KEY_REPEAT && digit !== KEY_EXPLAIN) {
    return same(state);
  }
  const ask: KeyAsk = digit === KEY_EXPLAIN ? "explain" : "repeat";
  return {
    state: { ...state, phase: "grading", speechStartMs: null, listenSinceMs: null },
    effects: [{ type: "clear" }, { type: "again", ask }],
  };
}

function onSpeechStart(state: FlowState, atMs: number): Flowed {
  const hers = state.phase === "listening" || (state.phase === "speaking" && !state.closing && !state.readout);
  return same(hers ? { ...state, speechStartMs: atMs } : state);
}

function onSpeechEnd(state: FlowState, atMs: number, options: FlowOptions): Flowed {
  if (state.speechStartMs === null) {
    return same(state);
  }
  if (state.phase === "listening") {
    // R-TEL-10: the detector reports the end late. Speech that had already stopped when the line stopped was under the line.
    const underTheLine = state.overSamjha && state.listenSinceMs !== null && atMs <= state.listenSinceMs;
    return underTheLine ? same({ ...state, speechStartMs: null, overSamjha: false }) : cutAnswer(state, atMs, options);
  }
  // R-TEL-9, R-TEL-10: a sound that ended under the line was never an answer; the line was not stopped.
  return same({ ...state, speechStartMs: null });
}

export function flow(state: FlowState, event: FlowEvent, options: FlowOptions = DEFAULT_FLOW): Flowed {
  if (state.phase === "ended") {
    return same(state);
  }
  switch (event.type) {
    case "say":
      return onSay(state, event);
    case "played":
      return state.phase === "speaking" && event.generation === state.generation
        ? finishedSpeaking(state, event.atMs)
        : same(state);
    case "speech_start":
      return onSpeechStart(state, event.atMs);
    case "speech_end":
      return onSpeechEnd(state, event.atMs, options);
    case "tick":
      if (state.phase === "speaking") {
        return tickSpeaking(state, event.atMs, event.quietMs, options);
      }
      return state.phase === "listening" ? tickListening(state, event.atMs, options) : same(state);
    case "key":
      return onKey(state, event.digit);
    case "unheard":
      return toPerson(state, "no_answer_possible");
    case "hangup":
      // R-TEL-17: whatever was passed stays as it stands; nothing more can pass.
      return {
        state: { ...state, phase: "ended", endReason: state.endReason ?? "hung_up" },
        effects: [{ type: "seal", reason: state.endReason ?? "hung_up" }],
      };
    default:
      return same(state);
  }
}
