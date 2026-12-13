import { forbiddenSpeech } from "@/core/forbidden-speech";
import { isEcho } from "@/core/grader-checks";
import { parseNumbers } from "@/core/numbers";
import { askRecord } from "@/core/script";
import { checkIdentity, isDone, takeHomeText, wantsPerson, type TakeHomeLine } from "@/core/take-home";
import type { Lang, Loan } from "@/core/types";
import { concat, FRAME_MS, FRAME_SAMPLES, mulawDecode, TEL_RATE, wavOf } from "./audio";
import { CALLBACK_UNAVAILABLE_LINE } from "./callback-unavailable";
import type { Line } from "./call";
import { DEFAULT_FLOW, KEY_PERSON } from "./call-flow";
import { lineClip } from "./clips";
import { NOTICE_LINE } from "./notice";
import { Vad } from "./vad";

interface TakeHomeDeps {
  lang: Lang;
  line: Line;
  loan: Loan;
  speak: (text: string, lang: Lang) => Promise<Uint8Array | null>;
  /** One reading from each independently identified provider. */
  hear: (clip: Blob, lang: Lang) => Promise<readonly string[]>;
  bookCallback: () => Promise<void>;
  complete?: () => Promise<void>;
  /** Line ids spoken and the identity verdict, never her words. */
  said?: (entry: { lines?: readonly string[]; identity?: string }) => void;
}

type Stage = "new" | "speaking" | "listening" | "reading" | "closing" | "ended";
type Heard = (readings: readonly string[] | null) => void;

const PROVIDER_DEADLINE_MS = 10_000;
const SILENCE_MS = 7_000;
const ECHO_TAIL_FRAMES = 12;
const MS_PER_SECOND = 1000;
const WITNESSES = 2;
const MAX_ID_RETRIES = 2;
const MAX_SILENCES = 3;

async function bounded<T>(action: () => Promise<T>, ms: number): Promise<T | null> {
  let timer: NodeJS.Timeout | undefined;
  const deadline = new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), ms).unref(); });
  try {
    return await Promise.race([Promise.resolve().then(action).catch(() => null), deadline]);
  } finally {
    clearTimeout(timer);
  }
}

/** The take-home number: she rings, proves who she is, and asks about her own loan (R-CALL-10, R-CALL-11, R-CALL-12, R-CALL-14). */
export class TakeHomeCall {
  private stage: Stage = "new";
  private mark = 0;
  private idTries = 0;
  private silences = 0;
  private spoken = "";
  private timer?: NodeJS.Timeout;
  private checkpoint?: { name: string; next: () => void };
  private work: Promise<void> = Promise.resolve();
  private transportClosed = false;
  private heard?: Heard;
  private vad = new Vad();
  private frames: Int16Array[] = [];
  private pending = new Int16Array(0);
  private speechStart: number | null = null;
  private settleFrames = 0;

  constructor(private readonly deps: TakeHomeDeps) {}

  get phase(): "speaking" | "ended" {
    return this.stage === "ended" ? "ended" : "speaking";
  }

  start(): Promise<void> {
    if (this.stage !== "new") return this.work;
    this.stage = "speaking";
    const notice = lineClip(this.deps.lang, NOTICE_LINE);
    const ask = () => this.say(["intro", "id_question"], (r) => this.identify(r));
    if (notice?.length) this.play(notice, ask, () => this.end());
    else ask();
    return this.work;
  }

  played(mark: string): void {
    const checkpoint = this.checkpoint;
    if (checkpoint?.name !== mark) return;
    this.clearTimer();
    checkpoint.next();
  }

  key(digit: string): void {
    if (digit === KEY_PERSON && this.stage !== "closing" && this.stage !== "ended") this.person();
  }

  async idle(): Promise<void> {
    let work: Promise<void>;
    do {
      work = this.work;
      await work;
    } while (work !== this.work);
  }

  closed(): void {
    this.transportClosed = true;
    this.end();
  }

  dropped(): Promise<void> {
    this.closed();
    return this.work;
  }

  timeout(): Promise<void> {
    return this.dropped();
  }

  media(payload: Uint8Array): void {
    if (this.stage !== "listening") return;
    const samples = concat([this.pending, mulawDecode(payload)]);
    let offset = 0;
    for (; offset + FRAME_SAMPLES <= samples.length && this.stage === "listening"; offset += FRAME_SAMPLES) {
      if (this.settleFrames > 0) {
        this.settleFrames -= 1;
        continue;
      }
      const frame = samples.subarray(offset, offset + FRAME_SAMPLES);
      this.frames.push(frame);
      const elapsed = this.frames.length * FRAME_MS;
      const voice = this.vad.feed(frame, elapsed);
      if (voice?.type === "start") {
        this.speechStart = voice.atMs;
        this.setTimer(() => this.silent(), DEFAULT_FLOW.maxAnswerMs);
      }
      if (voice?.type === "end" && this.speechStart !== null) {
        this.read(voice.atMs);
        break;
      }
      const expiresAt = this.speechStart === null ? SILENCE_MS : this.speechStart + DEFAULT_FLOW.maxAnswerMs;
      if (elapsed >= expiresAt) this.silent();
    }
    if (this.stage === "listening") this.pending = samples.slice(offset);
  }

  private identify(readings: readonly string[] | null): void {
    const verdict = readings ? checkIdentity(readings, this.deps.loan) : "unclear";
    this.deps.said?.({ identity: readings ? verdict : "silence" });
    if (verdict === "match") {
      this.say(["readback", "offer"], (r) => this.answer(r));
    } else if (verdict === "unclear" && this.idTries < MAX_ID_RETRIES) {
      this.idTries += 1;
      this.say(["not_heard", "id_question"], (r) => this.identify(r));
    } else {
      // Nothing about her loan is said to a caller who has not answered as her.
      this.book();
      this.say(["id_failed"], () => this.end(), true);
    }
  }

  private answer(readings: readonly string[] | null): void {
    if (readings === null) {
      this.silences += 1;
      if (this.silences >= MAX_SILENCES) this.say(["goodbye"], () => this.end(), true);
      else this.say(["prompt_more"], (r) => this.answer(r));
      return;
    }
    this.silences = 0;
    if (readings.length === 0) {
      this.say(["not_heard", "prompt_more"], (r) => this.answer(r));
      return;
    }
    if (readings.some(wantsPerson)) {
      this.person();
      return;
    }
    if (readings.every(isDone)) {
      this.say(["goodbye"], () => this.end(), true);
      return;
    }
    const { loan, lang } = this.deps;
    const answers = readings.map((text) => askRecord(text, loan, lang));
    const numbers = readings.map((text) => parseNumbers(text).join(","));
    const agreed = answers.every((a) => a.topic === answers[0].topic) && numbers.every((n) => n === numbers[0]);
    if (!agreed) this.say(["not_heard", "prompt_more"], (r) => this.answer(r));
    else this.say([answers[0].text, "prompt_more"], (r) => this.answer(r));
  }

  private person(): void {
    this.clearTimer();
    this.clearAudio();
    this.stage = "closing";
    if (!this.transportClosed) {
      try { this.deps.line.clear(); } catch { this.transportClosed = true; }
    }
    const book = this.deps.bookCallback;
    this.work = book().catch(() => book()).then(
      () => this.say(["person"], () => this.end(), true),
      () => {
        const clip = lineClip(this.deps.lang, CALLBACK_UNAVAILABLE_LINE);
        if (clip?.length && !this.transportClosed) this.play(clip, () => this.end(), () => this.end());
        else this.end();
      },
    );
  }

  private book(): void {
    this.deps.bookCallback().catch(() => undefined);
  }

  /** Speaks lines (ids or composed text), then listens and hands what was heard to `next`, or ends when `last`. */
  private say(parts: readonly (TakeHomeLine | string)[], next: Heard, last = false): void {
    const { loan, lang } = this.deps;
    this.deps.said?.({ lines: parts.map((part) => LINE_IDS.has(part) ? part : "answer") });
    const text = parts.map((part) => LINE_IDS.has(part) ? takeHomeText(part as TakeHomeLine, loan, lang) : part).join(" ");
    // An approved record answer can still trip the guard ("ज़्यादा है" in the total); her loan's readback answers instead, never a hang-up.
    const safe = forbiddenSpeech(text) ? ["readback", "prompt_more"].map((id) => takeHomeText(id as TakeHomeLine, loan, lang)).join(" ") : text;
    this.stage = last ? "closing" : "speaking";
    const stage = this.stage;
    this.spoken = safe;
    const audio = forbiddenSpeech(safe) ? Promise.resolve(null) : bounded(() => this.deps.speak(safe, lang), PROVIDER_DEADLINE_MS);
    this.work = audio.then((clip) => {
      if (this.stage !== stage || this.transportClosed) return;
      if (!clip?.length) { this.end(); return; }
      this.play(clip, last ? () => this.end() : () => this.listen(next), () => this.end());
    });
  }

  private listen(next: Heard): void {
    this.stage = "listening";
    this.heard = next;
    // A playback checkpoint can precede the last of the echo at the handset.
    this.settleFrames = ECHO_TAIL_FRAMES;
    this.setTimer(() => this.silent(), SILENCE_MS);
  }

  private silent(): void {
    if (this.stage !== "listening") return;
    this.clearTimer();
    this.clearAudio();
    this.heard?.(null);
  }

  private read(endedAt: number): void {
    this.clearTimer();
    this.stage = "reading";
    const from = Math.max(0, (this.speechStart ?? 0) - DEFAULT_FLOW.preRollMs);
    const pcm = concat(this.frames.slice(Math.floor(from / FRAME_MS), Math.ceil(endedAt / FRAME_MS)));
    this.clearAudio();
    const audio = new Blob([wavOf(pcm, TEL_RATE)], { type: "audio/wav" });
    const next = this.heard;
    this.work = bounded(() => this.deps.hear(audio, this.deps.lang), PROVIDER_DEADLINE_MS).then((readings) => {
      if (this.stage !== "reading") return;
      const usable = readings?.length === WITNESSES && readings.every((text) => text.trim() && !isEcho(text, [this.spoken]));
      // Readings that are not two of her own words count as not heard, which is not a silence.
      next?.(usable ? readings : []);
    });
  }

  private play(audio: Uint8Array, next: () => void, noAck: () => void): void {
    const name = `take-home-${++this.mark}`;
    this.setTimer(noAck, Math.ceil(audio.length * MS_PER_SECOND / TEL_RATE) + DEFAULT_FLOW.ackGraceMs);
    this.checkpoint = { name, next };
    try { this.deps.line.play(audio, name); } catch { this.closed(); }
  }

  private setTimer(action: () => void, ms: number): void {
    this.clearTimer();
    this.timer = setTimeout(action, ms).unref();
  }

  private clearTimer(): void {
    clearTimeout(this.timer);
    this.checkpoint = undefined;
  }

  private clearAudio(): void {
    this.frames = [];
    this.pending = new Int16Array(0);
    this.speechStart = null;
    this.vad = new Vad();
  }

  private end(): void {
    if (this.stage === "ended") return;
    this.stage = "ended";
    this.clearTimer();
    this.deps.complete?.().catch(() => undefined);
    if (this.transportClosed) return;
    this.transportClosed = true;
    this.deps.line.hangup();
  }
}

const LINE_IDS: ReadonlySet<string> = new Set<TakeHomeLine>(["intro", "id_question", "id_failed", "readback", "offer", "prompt_more", "not_heard", "goodbye", "person"]);
