// A whole call with no carrier and no keys (R-TEL-18). Her answers are the
// committed phone-grade sample clips: their frames go through the call's own
// speech detector, so the turn-taking is the real one, and the cut answer is
// graded as the sample it is ({ kind: "sample", id }), because with no keys the
// engine cannot hear audio. Reads no clock: time is the clips' own length.

import { sampleId, type SampleKind } from "@/core/samples";
import { FACT_ORDER, type FactId, type SessionState, type StepResult } from "@/core/types";
import { FRAME_MS, FRAME_SAMPLES, mulawDecode } from "./audio";
import { type CallEffect, type CallEvent, type CallState, step } from "./call-flow";
import { Vad } from "./vad";

/** Each line is taken to play for this long; the simulator does not decode Samjha's clips. */
const SIMULATED_LINE_MS = 1000;
/** Quiet on the line before and after her clip, so the detector learns the floor and closes the turn. */
const LEAD_MS = 600;
const TAIL_MS = 1000;
/** A call that runs this many steps has looped; the simulator stops it. */
const MAX_STEPS = 2000;

export interface SimulatorOptions {
  /** Her answer to the fact now asked, or null for silence. */
  answer: (session: SessionState, fact: FactId, turn: number) => SampleKind | null;
  /** The committed μ-law clip of a sample answer, by id. */
  clip: (id: string) => Uint8Array;
  /** The one judge. Null when it refuses. */
  grade: (session: SessionState, sampleId: string) => Promise<StepResult | null>;
}

export interface SimulatedCall {
  state: CallState;
  /** Every effect the flow asked for, in order. */
  effects: CallEffect[];
  /** Sample ids sent to the judge, in order. */
  graded: string[];
}

export async function simulateCall(start: CallState, options: SimulatorOptions): Promise<SimulatedCall> {
  let state = start;
  let nowMs = 0;
  let turn = 0;
  const effects: CallEffect[] = [];
  const graded: string[] = [];
  const queue: CallEvent[] = [{ type: "opened", atMs: 0 }];
  const vad = new Vad();
  let pendingSample: string | null = null;

  const feed = (pcm: Int16Array): void => {
    for (let at = 0; at + FRAME_SAMPLES <= pcm.length; at += FRAME_SAMPLES) {
      nowMs += FRAME_MS;
      const event = vad.feed(pcm.subarray(at, at + FRAME_SAMPLES), nowMs);
      if (event) {
        queue.push({ type: event.type === "start" ? "speech_start" : "speech_end", atMs: event.atMs });
      }
    }
  };
  const quiet = (ms: number): Int16Array => new Int16Array((ms / FRAME_MS) * FRAME_SAMPLES);

  for (let steps = 0; steps < MAX_STEPS && state.phase !== "ended"; steps += 1) {
    const event = queue.shift();
    if (!event) {
      break;
    }
    const next = step(state, event);
    state = next.state;
    effects.push(...next.effects);
    for (const effect of next.effects) {
      if (effect.type === "play") {
        nowMs += SIMULATED_LINE_MS * effect.items.length;
        queue.push({ type: "played", name: effect.checkpoint, atMs: nowMs });
      } else if (effect.type === "grade") {
        const id = pendingSample ?? "";
        graded.push(id);
        const result = await options.grade(state.session, id);
        queue.push(
          result ? { type: "graded", id: effect.id, result, atMs: nowMs } : { type: "grade_failed", id: effect.id, atMs: nowMs },
        );
      } else if (effect.type === "timer" && effect.id.startsWith("silence-")) {
        const fact = FACT_ORDER[state.session.factIndex] as FactId;
        const kind = options.answer(state.session, fact, turn);
        turn += 1;
        if (kind === null) {
          nowMs += effect.afterMs;
          queue.push({ type: "timer", id: effect.id, atMs: nowMs });
        } else {
          pendingSample = sampleId(fact, state.session.lang, kind);
          feed(quiet(LEAD_MS));
          feed(mulawDecode(options.clip(pendingSample)));
          feed(quiet(TAIL_MS));
        }
      } else if (effect.type === "timer") {
        nowMs += effect.afterMs;
        queue.push({ type: "timer", id: effect.id, atMs: nowMs });
      } else if (effect.type === "hangup") {
        queue.push({ type: "closed", atMs: nowMs });
      }
    }
  }
  return { state, effects, graded };
}
