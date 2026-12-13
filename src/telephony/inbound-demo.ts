import { FACT_ORDER, type FactId } from "@/core/types";
import { TEL_RATE } from "./audio";
import { CALLBACK_UNAVAILABLE_LINE } from "./callback-unavailable";
import { DEFAULT_FLOW, KEY_EXPLAIN, KEY_PERSON, KEY_REPEAT } from "./call-flow";
import { PERSON_LINE, type Line } from "./call";
import { NOTICE_LINE } from "./notice";

const KEY_WINDOW_MS = 7_000;
const ALL_TERMS = FACT_ORDER.map((fact) => `explain.${fact}`);
const MONEY_FACTS: readonly FactId[] = ["cash_in_hand", "instalment", "total"];
const MONEY_RECAP = MONEY_FACTS.map((fact) => `explain.${fact}`);

interface DemoDeps {
  line: Line;
  clip: (id: string) => Uint8Array | null;
  bookCallback: () => Promise<void>;
  complete: () => Promise<void>;
  said?: (lines: readonly string[]) => void;
}

export class InboundDemo {
  private ended = false;
  private requested = false;
  private generation = 0;
  private timer?: NodeJS.Timeout;
  private checkpoint?: { mark: string; next: () => void };
  private work: Promise<void> = Promise.resolve();

  constructor(private readonly deps: DemoDeps) {}

  get phase(): "speaking" | "ended" {
    return this.ended ? "ended" : "speaking";
  }

  start(): void {
    if (!this.ended) this.play([NOTICE_LINE, ...ALL_TERMS], () => this.waitForKey());
  }

  played(mark: string): void {
    const checkpoint = this.checkpoint;
    if (!checkpoint || mark !== checkpoint.mark) return;
    this.clearTimer();
    checkpoint.next();
  }

  key(digit: string): void {
    if (this.ended || this.requested || this.generation === 0) return;
    if (digit === KEY_PERSON) {
      this.requested = true;
      this.clearTimer();
      this.deps.line.clear();
      const book = this.deps.bookCallback;
      this.work = book().catch(() => book()).then(
        () => this.finishWith(PERSON_LINE),
        () => this.finishWith(CALLBACK_UNAVAILABLE_LINE),
      );
    } else if (digit === KEY_REPEAT || digit === KEY_EXPLAIN) {
      this.deps.line.clear();
      this.play(digit === KEY_REPEAT ? ALL_TERMS : MONEY_RECAP, () => this.waitForKey());
    }
  }

  idle(): Promise<void> {
    return this.work;
  }

  closed(): void {
    this.ended = true;
    this.clearTimer();
  }

  dropped(): Promise<void> {
    this.closed();
    return this.work;
  }

  timeout(): Promise<void> {
    return this.dropped();
  }

  private play(lines: readonly string[], next: () => void): void {
    this.clearTimer();
    const parts = lines.map(this.deps.clip);
    if (parts.some((part) => part === null)) {
      this.finish();
      return;
    }
    const audio = Buffer.concat(parts.filter((part) => part !== null));
    const mark = `demo-${++this.generation}`;
    this.checkpoint = { mark, next };
    this.deps.line.play(audio, mark);
    this.deps.said?.(lines);
    this.timer = setTimeout(() => this.played(mark), Math.ceil(audio.length * 1000 / TEL_RATE) + DEFAULT_FLOW.ackGraceMs).unref();
  }

  private waitForKey(): void {
    this.timer = setTimeout(() => this.finish(), KEY_WINDOW_MS).unref();
  }

  private finishWith(lineId: string): void {
    if (!this.ended) this.play([lineId], () => this.finish());
  }

  private clearTimer(): void {
    clearTimeout(this.timer);
    this.checkpoint = undefined;
  }

  private finish(): void {
    if (this.ended) return;
    this.closed();
    this.work = this.deps.complete().catch(() => undefined).then(() => this.deps.line.hangup());
  }
}
