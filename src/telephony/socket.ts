// The socket handler: Plivo's JSON frames in, the call flow's effects out.
// The only impure file in this folder. Everything it decides comes from
// call-flow.ts; everything it judges comes from gradeTurn (R-TEL-1).

import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Answer, TurnGraded, TurnRefusal } from "@/app/api/_lib/turn-engine";
import type { SessionState } from "@/core/types";
import { FRAME_SAMPLES, mulawDecode, resample, TEL_RATE, wavOf } from "./audio";
import { type CallEffect, type CallEvent, type CallState, type EndReason, step } from "./call-flow";
import { checkpointMessage, clearAudioMessage, playAudioMessages } from "./frames";
import { type SpeakDeps, speak, utteranceOf } from "./speak";
import { Vad } from "./vad";

/** The rate the recognisers are given her answer at. */
const ASR_RATE = 16000;
const MS_PER_S = 1000;
const SAFE_ID = /^[a-z_]+(\.[a-z_]+)*$/;
const SAFE_LANG = /^[a-z]+$/;

/** Plivo to us. Fields we do not use are left out. */
export type InboundFrame =
  | { event: "start"; streamId: string; callId: string }
  | { event: "media"; payload: Uint8Array }
  | { event: "dtmf"; digit: string }
  | { event: "playedStream"; name: string }
  | { event: "clearedAudio" }
  | { event: "stop" };

type Json = Record<string, unknown>;

const obj = (v: unknown): Json => (v && typeof v === "object" ? (v as Json) : {});
const str = (v: unknown): string => (typeof v === "string" ? v : "");

/** One text message from Plivo, or null when it is not one we know. */
export function parseFrame(text: string): InboundFrame | null {
  let msg: Json;
  try {
    msg = obj(JSON.parse(text));
  } catch {
    return null;
  }
  switch (msg.event) {
    case "start": {
      const start = obj(msg.start);
      return { event: "start", streamId: str(start.streamId), callId: str(start.callId) };
    }
    case "media":
      return { event: "media", payload: new Uint8Array(Buffer.from(str(obj(msg.media).payload), "base64")) };
    case "dtmf":
      return { event: "dtmf", digit: str(obj(msg.dtmf).digit) };
    case "playedStream":
      return { event: "playedStream", name: str(msg.name) };
    case "clearedAudio":
      return { event: "clearedAudio" };
    case "stop":
      return { event: "stop" };
    default:
      return null;
  }
}

/** The committed phone-grade clip of a script line, read from public/audio-tel. */
export async function readClip(lang: string, lineId: string): Promise<Uint8Array | null> {
  if (!SAFE_LANG.test(lang) || !SAFE_ID.test(lineId)) {
    return null;
  }
  try {
    return new Uint8Array(await readFile(join(process.cwd(), "public", "audio-tel", lang, `${lineId}.ulaw`)));
  } catch {
    return null;
  }
}

export interface Socket {
  send(text: string): void;
  close(): void;
}

export interface CallDeps extends SpeakDeps {
  grade(session: SessionState, answer: Answer): Promise<TurnGraded | TurnRefusal>;
  setTimer(fn: () => void, ms: number): unknown;
  /** Called on every save effect and when the call ends. */
  save?(state: CallState): Promise<void> | void;
  hangup?(reason: EndReason): Promise<void> | void;
}

/**
 * One call on one stream. Time is the call's own audio clock: the samples she has
 * sent so far. Effects run in order on one queue, so a clear never overtakes a play.
 */
export class CallSocket {
  state: CallState;
  streamId = "";
  private readonly socket: Socket;
  private readonly deps: CallDeps;
  private readonly vad = new Vad();
  // shortcut: keeps every sample of the call (16 KB a second); trim to a window if calls pass ~10 minutes.
  private heard: Int16Array[] = [];
  private samples = 0;
  private pending = new Int16Array(0);
  private queue: Promise<void> = Promise.resolve();
  private ended = false;

  constructor(state: CallState, socket: Socket, deps: CallDeps) {
    this.state = state;
    this.socket = socket;
    this.deps = deps;
  }

  get nowMs(): number {
    return (this.samples * MS_PER_S) / TEL_RATE;
  }

  /** Resolves when every effect queued so far has run. */
  idle(): Promise<void> {
    return this.queue;
  }

  onMessage(text: string): void {
    const frame = parseFrame(text);
    if (!frame || this.ended) {
      return;
    }
    switch (frame.event) {
      case "start":
        this.streamId = frame.streamId;
        this.dispatch({ type: "opened", atMs: this.nowMs });
        return;
      case "media":
        this.hear(mulawDecode(frame.payload));
        return;
      case "dtmf":
        this.dispatch({ type: "key", digit: frame.digit, atMs: this.nowMs });
        return;
      case "playedStream":
        this.dispatch({ type: "played", name: frame.name, atMs: this.nowMs });
        return;
      case "stop":
        this.onClose();
        return;
      default:
    }
  }

  /** The stream closed, with or without a stop frame. */
  onClose(): void {
    if (!this.ended) {
      this.dispatch({ type: "closed", atMs: this.nowMs });
      this.ended = true;
    }
  }

  dispatch(event: CallEvent): void {
    const { state, effects } = step(this.state, event);
    this.state = state;
    for (const effect of effects) {
      this.queue = this.queue.then(() => this.run(effect)).catch(() => undefined);
    }
  }

  private hear(pcm: Int16Array): void {
    this.heard.push(pcm);
    const joined = new Int16Array(this.pending.length + pcm.length);
    joined.set(this.pending);
    joined.set(pcm, this.pending.length);
    let offset = 0;
    while (joined.length - offset >= FRAME_SAMPLES) {
      this.samples += FRAME_SAMPLES;
      const event = this.vad.feed(joined.subarray(offset, offset + FRAME_SAMPLES), this.nowMs);
      offset += FRAME_SAMPLES;
      if (event) {
        this.dispatch({ type: event.type === "start" ? "speech_start" : "speech_end", atMs: event.atMs });
      }
    }
    this.pending = joined.slice(offset);
  }

  /** Her audio between two points on the call's clock. */
  cut(fromMs: number, toMs: number): Int16Array {
    const from = Math.max(0, Math.round((fromMs * TEL_RATE) / MS_PER_S));
    const to = Math.round((toMs * TEL_RATE) / MS_PER_S);
    const out = new Int16Array(Math.max(0, to - from));
    let at = 0;
    for (const part of this.heard) {
      const lo = Math.max(from, at);
      const hi = Math.min(to, at + part.length);
      if (hi > lo) {
        out.set(part.subarray(lo - at, hi - at), lo - from);
      }
      at += part.length;
    }
    return out;
  }

  private async run(effect: CallEffect): Promise<void> {
    switch (effect.type) {
      case "play":
        await this.play(effect.items, effect.checkpoint);
        return;
      case "clear":
        this.socket.send(clearAudioMessage(this.streamId));
        return;
      case "grade":
        // Not awaited: a grade can take seconds, and a barge-in or a key must not wait behind it.
        void this.grade(effect.id, effect.fromMs, effect.toMs, effect.overSamjha);
        return;
      case "timer": {
        const id = effect.id;
        this.deps.setTimer(() => this.dispatch({ type: "timer", id, atMs: this.nowMs }), effect.afterMs);
        return;
      }
      case "save":
        await this.deps.save?.(this.state);
        return;
      case "hangup":
        this.ended = true;
        await this.deps.save?.(this.state);
        await this.deps.hangup?.(effect.reason);
        this.socket.close();
        return;
      default:
    }
  }

  private async play(items: CallState["saying"], checkpoint: string): Promise<void> {
    const lang = this.state.session.lang;
    for (const item of items) {
      const spoken = await speak(utteranceOf(item, this.state.session), lang, this.deps);
      for (const msg of spoken ? playAudioMessages(spoken.audio) : []) {
        this.socket.send(msg);
      }
    }
    this.socket.send(checkpointMessage(this.streamId, checkpoint));
  }

  private async grade(id: string, fromMs: number, toMs: number, overSamjha: boolean): Promise<void> {
    const pcm = resample(this.cut(fromMs, toMs), TEL_RATE, ASR_RATE);
    const audio = new Blob([wavOf(pcm, ASR_RATE)], { type: "audio/wav" });
    let event: CallEvent;
    try {
      const out = await this.deps.grade(this.state.session, { kind: "audio", audio, channel: "phone", overSamjha });
      event = out.ok
        ? { type: "graded", id, result: out.result, atMs: this.nowMs }
        : { type: "grade_failed", id, atMs: this.nowMs };
    } catch {
      event = { type: "grade_failed", id, atMs: this.nowMs };
    }
    if (!this.ended) {
      this.dispatch(event);
    }
  }
}
