// A call with no carrier and no keys (R-TEL-18). A pretend line plays what
// Samjha sends and a scripted caller speaks the committed sample clips back,
// 20 ms at a time. The call flow, the speech detector and the judge are the
// real ones. The recognisers are replaced by fixture transcripts. A synthetic
// signal drives the detector for an answer that has no committed recording.

import { memoryStore, type Store } from "@/app/api/_lib/store";
import type { Answer, gradeTurn } from "@/app/api/_lib/turn-engine";
import type { Lang } from "@/core/types";
import { FRAME_MS, FRAME_SAMPLES, mulawEncode, MULAW_SILENCE, TEL_RATE } from "./audio";
import { Call, type AnswerWindow, type CallLog, type CallPlan, type CallRecord, type Line } from "./call";
import type { FlowOptions } from "./call-flow";
import { answerClip, lineClip, signingClip } from "./clips";

type Reply = { sample: string } | { text: string };

/** What the caller does about one thing Samjha says. */
export type CallerMove =
  /** Wait for the line to end, then say a recorded or transcript-only fixture. */
  | ({ do: "answer" } & Reply)
  /** Start saying it this long into Samjha's line. */
  | ({ do: "interrupt"; afterMs: number } & Reply)
  /** Make a short sound over the line, then answer once it has ended. */
  | { do: "cough"; sample: string; afterMs: number; forMs: number }
  /** Say nothing. */
  | { do: "silent" }
  | { do: "key"; digit: string }
  /** Hang up this long into the line. */
  | { do: "hangup"; afterMs: number }
  /** The stream drops this long into the line; the call itself stays up. */
  | { do: "drop"; afterMs: number };

export interface SimResult {
  log: CallLog[];
  /** Every line the pretend carrier was asked to play, and whether it was cut short. */
  played: { mark: string; ms: number; cleared: boolean; clearedAfterMs: number | null }[];
  record: CallRecord | null;
  hungUp: boolean;
  clockMs: number;
}

export interface SimOptions {
  lang: Lang;
  moves: readonly CallerMove[];
  /** Observe the committed clips at their start times, before any interruption. */
  onClip?: (startMs: number, audio: Uint8Array) => void;
  callId?: string;
  store?: Store;
  options?: FlowOptions;
  /** The check the call runs; with none, the six terms from the start. */
  plan?: CallPlan;
  /** Stands in for the judge, to show what a call does when the judge cannot hear. */
  gradeTurn?: typeof gradeTurn;
  /** Stop here even when the call has not ended, so a broken flow fails a test instead of hanging it. */
  maxMs?: number;
}

const SILENT_FRAME = new Uint8Array(FRAME_SAMPLES).fill(MULAW_SILENCE);
const FIXTURE_SIGNAL_HZ = 210;
const FIXTURE_SIGNAL_AMPLITUDE = 6000;
const FIXTURE_SIGNAL = mulawEncode(Int16Array.from({ length: TEL_RATE }, (_, i) =>
  FIXTURE_SIGNAL_AMPLITUDE * Math.sin(2 * Math.PI * FIXTURE_SIGNAL_HZ * i / TEL_RATE)));
const PAUSE_BEFORE_ANSWER_MS = 300;
const KEY_AFTER_MS = 200;
const DEFAULT_MAX_MS = 15 * 60 * 1000;
const MS_PER_BYTE = FRAME_MS / FRAME_SAMPLES;
const SIM_TS = "2026-12-13T00:00:00.000Z";

interface Playing {
  mark: string;
  startMs: number;
  endMs: number;
  index: number;
}

class PretendLine implements Line {
  constructor(private readonly onClip?: SimOptions["onClip"]) {}

  readonly played: SimResult["played"] = [];
  playing: Playing | null = null;
  hungUp = false;
  nowMs = 0;
  /** Counts lines begun, so the caller takes one move for each. */
  begun = 0;

  play(audio: Uint8Array, mark: string): void {
    this.onClip?.(this.nowMs, audio);
    const ms = Math.round(audio.length * MS_PER_BYTE);
    this.playing = { mark, startMs: this.nowMs, endMs: this.nowMs + ms, index: this.played.length };
    this.played.push({ mark, ms, cleared: false, clearedAfterMs: null });
    this.begun += 1;
  }

  clear(): void {
    if (this.playing) {
      const entry = this.played[this.playing.index];
      entry.cleared = true;
      entry.clearedAfterMs = this.nowMs - this.playing.startMs;
      this.playing = null;
    }
  }

  hangup(): void {
    this.hungUp = true;
  }
}

/** The caller's side: which bytes she is sending at each moment. */
class Caller {
  constructor(private readonly onClip: (audio: Uint8Array) => void) {}

  private speech: Uint8Array | null = null;
  private at = 0;
  private lastAnswer: Answer | null = null;

  say(reply: Reply, limitMs?: number): void {
    const clip = "sample" in reply ? answerClip(reply.sample) : FIXTURE_SIGNAL;
    if (!clip) throw new Error(`no phone clip for sample ${"sample" in reply ? reply.sample : "(no ID)"}`);
    const limit = limitMs === undefined ? clip.length : Math.min(clip.length, Math.round(limitMs / MS_PER_BYTE));
    this.speech = clip.subarray(0, limit);
    if ("sample" in reply) this.onClip(this.speech);
    this.at = 0;
    if (limitMs === undefined) {
      this.lastAnswer = "sample" in reply ? { kind: "sample", id: reply.sample } : { kind: "text", text: reply.text };
    }
  }

  heard(window: AnswerWindow): Answer {
    if (window.audio.size === 0 || !this.lastAnswer) return { kind: "audio", audio: new Blob([]), channel: "phone" };
    const answer = this.lastAnswer;
    this.lastAnswer = null;
    // A recording can contain sound after the detector finds the end of its answer.
    this.speech = null;
    return answer;
  }

  frame(): Uint8Array {
    if (!this.speech) {
      return SILENT_FRAME;
    }
    const frame = new Uint8Array(FRAME_SAMPLES).fill(MULAW_SILENCE);
    frame.set(this.speech.subarray(this.at, this.at + FRAME_SAMPLES));
    this.at += FRAME_SAMPLES;
    if (this.at >= this.speech.length) {
      this.speech = null;
    }
    return frame;
  }
}

interface Plan {
  move: CallerMove;
  lineStartMs: number;
  /** Steps of the move already taken. */
  step: number;
}

/** Takes the next step of the caller's move when its moment comes; true when the call should stop being fed. */
function act(plan: Plan, line: PretendLine, caller: Caller, call: Call): "go" | "hangup" | "drop" {
  const { move } = plan;
  const sinceStart = line.nowMs - plan.lineStartMs;
  const lineOver = line.playing === null;
  switch (move.do) {
    case "answer":
      if (plan.step === 0 && lineOver) {
        plan.step = 1;
        plan.lineStartMs = line.nowMs;
      } else if (plan.step === 1 && sinceStart >= PAUSE_BEFORE_ANSWER_MS) {
        plan.step = 2;
        caller.say(move);
      }
      return "go";
    case "interrupt":
      if (plan.step === 0 && sinceStart >= move.afterMs) {
        plan.step = 1;
        caller.say(move);
      }
      return "go";
    case "cough":
      if (plan.step === 0 && sinceStart >= move.afterMs) {
        plan.step = 1;
        caller.say(move, move.forMs);
      } else if (plan.step === 1 && lineOver) {
        plan.step = 2;
        plan.lineStartMs = line.nowMs;
      } else if (plan.step === 2 && sinceStart >= PAUSE_BEFORE_ANSWER_MS) {
        plan.step = 3;
        caller.say(move);
      }
      return "go";
    case "key":
      if (plan.step === 0 && lineOver) {
        plan.step = 1;
        plan.lineStartMs = line.nowMs;
      } else if (plan.step === 1 && sinceStart >= KEY_AFTER_MS) {
        plan.step = 2;
        call.key(move.digit);
      }
      return "go";
    case "hangup":
      return sinceStart >= move.afterMs ? "hangup" : "go";
    case "drop":
      return sinceStart >= move.afterMs ? "drop" : "go";
    default:
      return "go";
  }
}

/** Runs one stream of a call from its first line until it ends, drops or runs out of time. */
export async function simulateCall(sim: SimOptions): Promise<SimResult> {
  const store = sim.store ?? memoryStore();
  const callId = sim.callId ?? "sim-call";
  const line = new PretendLine(sim.onClip);
  const caller = new Caller((audio) => sim.onClip?.(line.nowMs, audio));
  const log: CallLog[] = [];
  let ids = 0;
  const call = new Call({
    callId,
    lang: sim.lang,
    line,
    store,
    clip: lineClip,
    spoken: signingClip,
    plan: () => Promise.resolve(sim.plan ?? null),
    answerOf: (window) => caller.heard(window),
    now: () => SIM_TS,
    newId: () => `sim-${(ids += 1)}`,
    log: (entry) => log.push(entry),
    options: sim.options,
    gradeTurn: sim.gradeTurn,
  });

  await call.start();
  const maxMs = sim.maxMs ?? DEFAULT_MAX_MS;
  let plan: Plan | null = null;
  let taken = 0;
  let seen = 0;
  let ending: "hangup" | "drop" | null = null;

  while (!line.hungUp && call.phase !== "ended" && line.nowMs < maxMs && ending === null) {
    if (line.begun > seen) {
      seen = line.begun;
      const move = sim.moves[taken];
      taken += 1;
      plan = move ? { move, lineStartMs: line.nowMs, step: 0 } : null;
    }
    if (plan) {
      const next = act(plan, line, caller, call);
      ending = next === "go" ? null : next;
    }
    if (ending === null) {
      call.media(caller.frame());
      line.nowMs += FRAME_MS;
      const playing: Playing | null = line.playing;
      if (playing && line.nowMs >= playing.endMs) {
        line.playing = null;
        call.played(playing.mark);
      }
    }
    await call.idle();
  }

  if (ending === "hangup") {
    call.closed();
  } else if (ending === "drop") {
    await call.dropped();
  }
  await call.idle();
  const raw = await store.get(`call:${callId}`);
  return {
    log,
    played: line.played,
    record: raw ? (JSON.parse(raw) as CallRecord) : null,
    hungUp: line.hungUp,
    clockMs: line.nowMs,
  };
}
