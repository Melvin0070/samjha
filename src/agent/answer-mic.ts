import { DEFAULT_VAD } from "@/telephony/vad";
import { ClipRecorder } from "./clip";
import { requestMic } from "./mic-permission";
import { MicTurns } from "./mic-turns";

const MIC_CONSTRAINTS: MediaStreamConstraints = {
  audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
};
/** These answers are sentences, not one figure: a pause to think must not end her turn. */
export const OPEN_ANSWER_VAD = { ...DEFAULT_VAD, closeMs: 1200 };
/** Lets the last of Samjha's line leave the loudspeaker before anything counts as her voice. */
const SETTLE_MS = 250;
const MAX_HELD_MS = 20_000;

function release(stream: MediaStream): void {
  for (const track of stream.getTracks()) track.stop();
}

/**
 * The microphone for her application answers (R-NEED-10). It takes one turn at a time, and only after
 * Samjha's line has ended: these answers are kept in her words, so a line of Samjha's must not get in.
 */
export class AnswerMic {
  private stream: MediaStream | null = null;
  private recorder: ClipRecorder | null = null;
  private onBlock: ((samples: Float32Array, rate: number, endMs: number) => void) | null = null;
  private endTurn: ((clip: Blob | null) => void) | null = null;
  private finishNow: (() => void) | null = null;
  /** Moves on at every close, so a permission granted too late does not leave the microphone open. */
  private generation = 0;

  async open(): Promise<boolean> {
    if (this.recorder) return true;
    this.generation += 1;
    const mine = this.generation;
    return new Promise((resolve) => {
      const giveUp = () => {
        if (this.generation === mine) this.generation += 1;
        resolve(false);
      };
      requestMic(() => navigator.mediaDevices.getUserMedia(MIC_CONSTRAINTS), giveUp)
        .then((stream) => this.attach(stream, mine))
        .then(resolve, giveUp);
    });
  }

  private async attach(stream: MediaStream, mine: number): Promise<boolean> {
    if (this.generation !== mine) {
      release(stream);
      return false;
    }
    let recorder: ClipRecorder;
    try {
      recorder = await ClipRecorder.create(stream, () => undefined, (samples, rate, endMs) => this.onBlock?.(samples, rate, endMs));
    } catch (error) {
      release(stream);
      throw error;
    }
    if (this.generation !== mine) {
      recorder.close();
      release(stream);
      return false;
    }
    this.stream = stream;
    this.recorder = recorder;
    return true;
  }

  /** Her next answer, or null when she said nothing. By hand, only `finish` or the time limit ends it. */
  listen(byHand: boolean): Promise<Blob | null> {
    const from = performance.now();
    return new Promise((resolve) => {
      const limit = window.setTimeout(() => this.finishNow?.(), MAX_HELD_MS);
      this.endTurn = (clip) => {
        window.clearTimeout(limit);
        this.endTurn = null;
        this.finishNow = null;
        this.onBlock = null;
        resolve(clip);
      };
      const cut = (startMs: number, endMs: number) => {
        this.endTurn?.(this.recorder?.cut(Math.max(from, startMs), endMs)?.blob ?? null);
      };
      this.finishNow = () => cut(from, performance.now());
      if (byHand) return;

      const turns = new MicTurns(OPEN_ANSWER_VAD);
      turns.listen(from);
      this.onBlock = (samples, rate, endMs) => {
        if (endMs - from < SETTLE_MS) return;
        for (const event of turns.feed(samples, rate, endMs, false)) {
          if (event.type === "answer") cut(event.startMs, event.endMs);
          else if (event.type === "silence") this.endTurn?.(null);
        }
      };
    });
  }

  /** The officer says she has finished: send what was heard so far. */
  finish(): void {
    this.finishNow?.();
  }

  close(): void {
    this.generation += 1;
    this.endTurn?.(null);
    this.recorder?.close();
    this.recorder = null;
    if (this.stream) release(this.stream);
    this.stream = null;
  }
}
