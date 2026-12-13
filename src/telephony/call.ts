// One phone call. It feeds line audio to the speech detector and the call flow,
// carries out what the flow asks, and hands her answer to the one judge
// (R-TEL-1). It knows nothing of the carrier: a real socket and the simulated
// call both sit behind `Line`. Audio drives turn-taking. Wall timers bound
// work that can stall even if no further frame arrives.

import { gradeTurn as engineGradeTurn, type Answer } from "@/app/api/_lib/turn-engine";
import { boundLoan } from "@/app/api/_lib/record-lender";
import { STORE_PREFIX, type Store } from "@/app/api/_lib/store";
import { forbiddenSpeech } from "@/core/forbidden-speech";
import { LOANS, SEED_LOAN } from "@/core/loan";
import { isClauseFact } from "@/core/check-facts";
import { askLineId } from "@/core/script";
import { createSession, isWhatIf, sayItemText } from "@/core/session";
import { signingLine } from "@/core/signing-lines";
import type { FactId, InsuranceChoice, Lang, SayItem, SessionState, Verdict } from "@/core/types";
import type { ProbeKind } from "@/core/understanding";
import { NOTICE_LINE } from "./notice";
import { FRAME_SAMPLES, mulawDecode, rms, TEL_RATE, wavOf } from "./audio";
import { CALLBACK_UNAVAILABLE_LINE } from "./callback-unavailable";
import {
  DEFAULT_FLOW,
  flow,
  startFlow,
  type EndReason,
  type FlowEffect,
  type FlowEvent,
  type FlowOptions,
  type FlowState,
  type KeyAsk,
} from "./call-flow";
import { GRADING_CUE } from "./grading-cue";
import { savePhoneEnding } from "./seal";
import { Vad } from "./vad";

/** The carrier, as far as a call needs it. */
export interface Line {
  /** Queue raw μ-law and ask for `mark` back once all of it has been played. */
  play(audio: Uint8Array, mark: string): void;
  /** Drop whatever is queued or playing. */
  clear(): void;
  hangup(): void;
}

/** The stretch of the call the flow cut as her answer. */
export interface AnswerWindow {
  /** 8 kHz WAV; empty for a silence. */
  audio: Blob;
  fromMs: number;
  toMs: number;
  overSamjha: boolean;
}

/** Which check a call runs, and where it begins when it is not the beginning. */
export interface CallPlan {
  flow?: "signing";
  /** R-TEL-35: the loan the check is on, from LOANS. Absent: the seed loan. */
  loanId?: string;
  /** A check already under way, such as revised terms to be said back (R-TEL-23). */
  resume?: { state: SessionState; say: SayItem[] };
  /** The call was to open on revised terms and they cannot be found: nothing may be said from the old ones. */
  lost?: true;
}

export type CallOutcome = SessionState["status"];

/** What is kept for a call. No number, no audio. */
export interface CallRecord {
  version: 1;
  callId: string;
  session: SessionState;
  /** The lines last spoken, so a new stream can pick the call up at the same question. */
  lastSay: SayItem[];
  /** Those lines were the call's last: a new stream says them and ends, and asks nothing. */
  closing: boolean;
  /** Why the call was closing, when it was. */
  pendingEnd: EndReason | null;
  /** The check's outcome; a call that ended early is `not_finished` whatever was passed (R-TEL-17). */
  outcome: CallOutcome;
  endReason: EndReason | null;
  streams: number;
  updatedAt: string;
}

export type CallLog =
  | { type: "said"; lines: string[]; closing: boolean; fallback: boolean }
  | { type: "heard"; verdict: Verdict; heard: string; factId: string | null; overSamjha: boolean; ms: number; level: number; counted: boolean; choice?: InsuranceChoice; probe?: ProbeKind }
  | { type: "stopped"; atMs: number; level: number; floor: number }
  | { type: "key"; ask: KeyAsk | "person" }
  | { type: "resumed"; factIndex: number }
  | { type: "ended"; reason: EndReason; outcome: CallOutcome };

export interface CallDeps {
  callId: string;
  lang: Lang;
  line: Line;
  store: Store;
  /** The committed phone clip of a script line, or null when there is none. */
  clip: (lang: Lang, lineId: string) => Uint8Array | null;
  /** The recorded clip of a signing line with exactly these words, or null. */
  spoken?: (lang: Lang, text: string) => Uint8Array | null;
  /** What this call is for; with none it is the six-term check from the start. */
  plan?: () => Promise<CallPlan | null>;
  /** Speech made from server-composed text, as μ-law; null when it cannot be made. */
  speak?: (text: string, lang: Lang) => Promise<Uint8Array | null>;
  /** How her audio becomes an answer for the judge. The simulated call swaps in the clip's own id. */
  answerOf?: (window: AnswerWindow) => Answer;
  gradeTurn?: typeof engineGradeTurn;
  bookCallback?: () => Promise<void>;
  /** Wall time, for the record only; no decision reads it. */
  now: () => string;
  newId: () => string;
  log?: (entry: CallLog) => void;
  options?: FlowOptions;
}

/** Her audio is kept this long, which covers the longest answer the flow allows. */

const KEEP_MS = 30_000;
const CLAUSE_LINE = /^(?:explain|ask)\.(.+)$/;
const KEEP_SAMPLES = (KEEP_MS / 1000) * TEL_RATE;
const MS_PER_SAMPLE = 1000 / TEL_RATE;
const MARK_PREFIX = "g";
const GRADING_DEADLINE_MS = 15_000;
const CUE_DELAY_MS = 750;
export const PERSON_LINE = "branch_review";
/** A day: long enough to pick a call up, short enough that a finished call does not linger. */
const RECORD_TTL_SEC = 86_400;
const MAX_FAILED_JOBS = 1;
const MAX_MISSES = 1;
/** Answers in a row lost under Samjha's own line before a person takes over, so a loud echo cannot hold her on the call. */
const MAX_OVERLAPS = 3;
/** Above a phone's echo of Samjha's own line, below a person speaking into it. To be tuned from real calls. */
const ECHO_GUARD_RMS = 0.05;
const LEVEL_WINDOW_MS = 300;
const AGAINST_HER: ReadonlySet<Verdict> = new Set(["fail", "partial", "void"]);
const round3 = (value: number): number => Math.round(value * 1000) / 1000;
const NO_RECOGNISER = 503;
const ONCE_ONLY: ReadonlySet<string> = new Set(["greeting", "pass"]);

function join(parts: readonly Uint8Array[]): Uint8Array {
  const whole = new Uint8Array(parts.reduce((n, part) => n + part.length, 0));
  let at = 0;
  for (const part of parts) {
    whole.set(part, at);
    at += part.length;
  }
  return whole;
}

const phoneAnswer = (window: AnswerWindow): Answer => ({
  kind: "audio",
  audio: window.audio,
  channel: "phone",
  overSamjha: window.overSamjha,
});

export class Call {
  private readonly deps: CallDeps;
  private readonly options: FlowOptions;
  private readonly vad = new Vad();
  private state: FlowState = startFlow();
  private session: SessionState | null = null;
  private lastSay: SayItem[] = [];
  private streams = 0;
  /** Samples heard since the call began: the clock. */
  private samples = 0;
  private kept = new Int16Array(0);
  private keptFrom = 0;
  private pending = new Int16Array(0);
  private queued: Uint8Array | null = null;
  private interruptGrade?: () => void;
  private cueMark: string | null = null;
  private failures = 0;
  /** Times in a row the judge could not be reached. */
  private misses = 0;
  private overlaps = 0;
  private closing = false;
  /** One piece of slow work at a time, in order, so two answers never race for the same session. */
  private work: Promise<void> = Promise.resolve();

  constructor(deps: CallDeps) {
    this.deps = deps;
    this.options = deps.options ?? DEFAULT_FLOW;
  }

  get clockMs(): number {
    return Math.round(this.samples * MS_PER_SAMPLE);
  }

  get phase(): FlowState["phase"] {
    return this.state.phase;
  }

  /** Resolves when nothing is being graded or spoken up. */
  idle(): Promise<void> {
    return this.work;
  }

  /** Opens the call: a new check, or the one this call was already on (R-TEL-13). */
  start(): Promise<void> {
    return this.enqueue(async () => {
      const saved = await this.load();
      if (saved && saved.outcome === "active" && saved.endReason === null) {
        this.session = saved.session;
        this.streams = saved.streams + 1;
        // The deadline may have fired while the saved call was being read.
        if (this.state.phase === "ended") {
          this.lastSay = saved.lastSay;
          return;
        }
        this.state = startFlow(saved.pendingEnd);
        this.deps.log?.({ type: "resumed", factIndex: saved.session.factIndex });
        await this.say(saved.lastSay, saved.closing);
        return;
      }
      if (saved) {
        // The check on this call is over; a new stream has nothing to say.
        this.state = { ...this.state, phase: "ended", endReason: saved.endReason };
        this.deps.line.hangup();
        return;
      }
      let plan = (await this.deps.plan?.()) ?? null;
      const loan = plan?.loanId === undefined ? SEED_LOAN : LOANS[plan.loanId];
      if (!loan) {
        // R-TEL-35: an unknown loan is never swapped for another; the call says nothing and ends.
        plan = { ...plan, lost: true };
      }
      const opened = plan?.resume ?? createSession(boundLoan(loan ?? SEED_LOAN), this.deps.lang, this.deps.newId(), this.deps.now(), plan?.flow, plan?.flow === "signing");
      this.session = opened.state;
      this.streams = 1;
      if (plan?.lost) {
        this.state = { ...this.state, phase: "ended", endReason: "no_answer_possible" };
        await this.seal("no_answer_possible");
        this.deps.line.hangup();
        return;
      }
      // The call's own notice (R-TEL-16) says what the signing notice says, and how to reach a person on a phone.
      const notice = opened.state.signing ? signingLine(opened.state.lang, opened.state.loan, "notice").text : null;
      await this.say(opened.say.filter((item) => item.kind !== "dynamic" || item.text !== notice), false, true);
    });
  }

  /** Her side of the line, as raw μ-law, in pieces of any size. */
  media(mulaw: Uint8Array): void {
    const pcm = mulawDecode(mulaw);
    this.keep(pcm);
    const joined = new Int16Array(this.pending.length + pcm.length);
    joined.set(this.pending);
    joined.set(pcm, this.pending.length);
    let at = 0;
    for (; at + FRAME_SAMPLES <= joined.length; at += FRAME_SAMPLES) {
      this.samples += FRAME_SAMPLES;
      this.vad.guardRms = this.state.phase === "speaking" ? ECHO_GUARD_RMS : 0;
      const heard = this.vad.feed(joined.subarray(at, at + FRAME_SAMPLES), this.clockMs);
      if (heard) {
        this.dispatch({ type: heard.type === "start" ? "speech_start" : "speech_end", atMs: heard.atMs });
      }
      this.dispatch({ type: "tick", atMs: this.clockMs, quietMs: this.vad.quietForMs });
    }
    this.pending = joined.slice(at);
  }

  /** The carrier says it has played up to this mark. */
  played(mark: string): void {
    if (mark === this.cueMark) {
      this.cueMark = null;
      return;
    }
    const generation = Number.parseInt(mark.slice(MARK_PREFIX.length), 10);
    if (mark.startsWith(MARK_PREFIX) && Number.isFinite(generation)) {
      this.dispatch({ type: "played", atMs: this.clockMs, generation });
    }
  }

  key(digit: string): void {
    this.dispatch({ type: "key", atMs: this.clockMs, digit });
  }

  /** She hung up. */
  closed(): void {
    this.interruptGrade?.();
    this.dispatch({ type: "hangup", atMs: this.clockMs });
  }

  /** The stream dropped but the call may still be up: keep the check where it is for the next stream. */
  dropped(): Promise<void> {
    this.interruptGrade?.();
    if (this.state.phase !== "ended") {
      this.state = { ...this.state, phase: "ended" };
    }
    return this.work;
  }

  timeout(reason: "grading_timeout" | "media_timeout" | "call_limit"): Promise<void> {
    if (this.state.phase === "ended") return this.work;
    this.state = { ...this.state, phase: "ended", endReason: reason };
    this.interruptGrade?.();
    return this.enqueue(async () => {
      try {
        await this.seal(reason);
      } finally {
        this.deps.line.hangup();
      }
    });
  }

  private enqueue(job: () => Promise<void>): Promise<void> {
    const handoffWasPending = this.state.endReason === "asked_for_person";
    this.work = this.work.then(job).catch(() => {
      // A stale turn failure must not schedule an automatic handoff after the caller asked for one.
      if (!handoffWasPending && this.state.endReason === "asked_for_person") return;
      this.failures += 1;
      if (this.failures > MAX_FAILED_JOBS) {
        // Even the closing line could not be said: seal and end the call rather than hold her on a dead line.
        this.state = { ...this.state, phase: "ended", endReason: "no_answer_possible" };
        return this.save("no_answer_possible")
          .catch(() => undefined)
          .then(() => this.deps.line.hangup());
      }
      this.dispatch({ type: "unheard", atMs: this.clockMs });
    });
    return this.work;
  }

  private keep(pcm: Int16Array): void {
    const joined = new Int16Array(this.kept.length + pcm.length);
    joined.set(this.kept);
    joined.set(pcm, this.kept.length);
    const drop = Math.max(0, joined.length - KEEP_SAMPLES);
    this.kept = drop > 0 ? joined.slice(drop) : joined;
    this.keptFrom += drop;
  }

  /** How loud that stretch of her side was, 0 to 1. For tuning; it decides nothing. */
  private levelOf(fromMs: number, toMs: number): number {
    const from = Math.max(0, Math.round(fromMs / MS_PER_SAMPLE) - this.keptFrom);
    const to = Math.max(from, Math.round(toMs / MS_PER_SAMPLE) - this.keptFrom);
    return round3(rms(this.kept.subarray(from, to)));
  }

  private windowOf(fromMs: number, toMs: number, overSamjha: boolean): AnswerWindow {
    const from = Math.max(0, Math.round(fromMs / MS_PER_SAMPLE) - this.keptFrom);
    const to = Math.max(from, Math.round(toMs / MS_PER_SAMPLE) - this.keptFrom);
    const pcm = this.kept.slice(from, to);
    const audio = pcm.length === 0 ? new Blob([]) : new Blob([wavOf(pcm, TEL_RATE)], { type: "audio/wav" });
    return { audio, fromMs, toMs, overSamjha };
  }

  private dispatch(event: FlowEvent): void {
    const next = flow(this.state, event, this.options);
    this.state = next.state;
    for (const effect of next.effects) {
      this.carryOut(effect);
    }
  }

  private carryOut(effect: FlowEffect): void {
    switch (effect.type) {
      case "play":
        if (this.queued) {
          this.deps.line.play(this.queued, `${MARK_PREFIX}${effect.generation}`);
          this.queued = null;
        }
        break;
      case "clear":
        this.deps.line.clear();
        this.deps.log?.({ type: "stopped", atMs: this.clockMs, level: this.levelOf(this.clockMs - LEVEL_WINDOW_MS, this.clockMs), floor: round3(this.vad.floor) });
        break;
      case "grade": {
        const window = this.windowOf(effect.fromMs, effect.toMs, effect.overSamjha);
        this.enqueue(() => this.grade(window));
        break;
      }
      case "again":
        this.deps.log?.({ type: "key", ask: effect.ask });
        this.enqueue(() => this.say(this.againLines(effect.ask), false));
        break;
      case "person":
        if (effect.reason === "asked_for_person") {
          this.interruptGrade?.();
          this.deps.log?.({ type: "key", ask: "person" });
        }
        this.enqueue(() => this.handoff(effect.reason));
        break;
      case "seal":
        this.enqueue(() => this.seal(effect.reason));
        break;
      case "hangup":
        // After the seal is written: the carrier comes straight back to ask what to do next.
        this.enqueue(() => Promise.resolve(this.deps.line.hangup()));
        break;
      default:
        break;
    }
  }

  private async handoff(reason: EndReason): Promise<void> {
    const book = this.deps.bookCallback;
    if (reason === "asked_for_person" && book) {
      try {
        await book().catch(() => book());
      } catch {
        if (this.state.phase === "ended") return;
        this.state = { ...this.state, endReason: "no_answer_possible" };
        // The store that saves playback state may be the same one that refused the callback.
        const audio = this.deps.clip(this.deps.lang, CALLBACK_UNAVAILABLE_LINE);
        this.playSpeech(audio ?? new Uint8Array(0), [CALLBACK_UNAVAILABLE_LINE], true, false);
        return;
      }
    }
    await this.say([{ kind: "fixed", lineId: PERSON_LINE }], true);
  }

  /** R-TEL-12: a key repeats; it is never an answer. */
  private againLines(ask: KeyAsk): SayItem[] {
    const teaching = ask === "explain" && !this.exactQuestionOpen() ? this.teaching() : [];
    if (teaching.length > 0) {
      return teaching;
    }
    // The question again, without the greeting or the "exactly right" that came before it.
    const again = this.lastSay.filter((item) => item.kind !== "fixed" || !ONCE_ONLY.has(item.lineId));
    return again.length > 0 ? again : this.lastSay;
  }

  private exactQuestionOpen(): boolean {
    const session = this.session;
    return session !== null && (session.signing?.phase === "consent" || session.signing?.probe !== undefined || isWhatIf(session));
  }

  private retainWhatIf(before: SessionState, spoken: SayItem[]): SayItem[] {
    const after = this.session;
    const question = this.lastSay.at(-1);
    if (!after || after.status !== "active" || !isWhatIf(before) || !isWhatIf(after) || question?.kind !== "dynamic" ||
        before.facts[before.factIndex].failures !== after.facts[after.factIndex].failures) return spoken;
    // A nudge carries no question, and a spoken repeat can issue the first case again.
    const last = spoken.at(-1);
    if (last?.kind !== "dynamic") return [...spoken, question];
    return last.text === question.text ? spoken : [...spoken.slice(0, -1), question];
  }

  /** The explanation and question she is on, as the server words them for this loan. */
  private teaching(): SayItem[] {
    const session = this.session;
    const factId = session?.facts[session.factIndex]?.factId;
    if (!session || !factId) {
      return [];
    }
    const question: SayItem = { kind: "fixed", lineId: askLineId(factId, []) };
    if (session.signing?.phase === "recheck") {
      // The recorded explanation names the amount before the insurance came off.
      return [signingLine(session.lang, session.loan, "cash"), question];
    }
    return [{ kind: "fixed", lineId: `explain.${factId}` }, question];
  }

  /** A clip speaks the seed loan's figures: it stands for a line only when the words are the same. */
  private isSeedLine(item: SayItem): item is Extract<SayItem, { kind: "fixed" }> {
    const session = this.session;
    if (item.kind !== "fixed" || !session) return item.kind === "fixed";
    // R-TEL-35: the seed loan has no clauses, so a clause line has no seed wording to compare.
    const factId = CLAUSE_LINE.exec(item.lineId)?.[1];
    if (factId && isClauseFact(factId as FactId)) return false;
    return sayItemText(item, session) === sayItemText(item, { ...session, loan: SEED_LOAN });
  }

  /** The recording of a line, when these exact words were recorded. */
  private recorded(item: SayItem): Uint8Array | null {
    const { lang, clip, spoken } = this.deps;
    if (this.isSeedLine(item)) {
      return clip(lang, item.lineId);
    }
    return this.session ? (spoken?.(lang, sayItemText(item, this.session)) ?? null) : null;
  }

  private async waitForGrade(session: SessionState, answer: Answer) {
    // The engine proposes a result without committing it. A timeout, hang-up
    // or stream change releases the queue even if that result never arrives.
    const interrupted = Promise.withResolvers<null>();
    this.interruptGrade = () => interrupted.resolve(null);
    const deadline = setTimeout(() => void this.timeout("grading_timeout"), GRADING_DEADLINE_MS);
    let cue: ReturnType<typeof setTimeout> | undefined;
    if (answer.kind === "audio" && answer.audio.size > 0) {
      cue = setTimeout(() => {
        if (this.state.phase !== "grading") return;
        // Separate marks keep a late cue acknowledgement out of the question flow.
        this.cueMark = `cue-${this.state.generation}`;
        try {
          this.deps.line.play(GRADING_CUE, this.cueMark);
        } catch {
          // A socket may close under this timer. The cue cannot decide the turn.
          this.cueMark = null;
        }
      }, CUE_DELAY_MS);
    }
    try {
      const grade = (this.deps.gradeTurn ?? engineGradeTurn)(session, answer);
      return await Promise.race([grade, interrupted.promise]);
    } finally {
      clearTimeout(cue);
      clearTimeout(deadline);
      this.interruptGrade = undefined;
      if (this.cueMark && this.state.phase === "grading") this.deps.line.clear();
      this.cueMark = null;
    }
  }

  private async grade(window: AnswerWindow): Promise<void> {
    const session = this.session;
    if (!session || this.state.phase === "ended") {
      return;
    }
    const startedAt = this.clockMs;
    const graded = await this.waitForGrade(session, (this.deps.answerOf ?? phoneAnswer)(window));
    if (!graded || this.state.phase !== "grading" || this.state.endReason !== null) {
      return;
    }
    if (!graded.ok) {
      this.misses += 1;
      // R-TEL-18: no recogniser at all ends the call; one that failed this once is asked again.
      if (graded.status === NO_RECOGNISER || this.misses > MAX_MISSES) {
        this.dispatch({ type: "unheard", atMs: this.clockMs });
      } else {
        await this.say(this.lastSay, false);
      }
      return;
    }
    this.misses = 0;
    // What she said over Samjha's line may be half an answer or the line's own echo. It can pass; it is never held against her.
    // R-TEL-22: a choice on the insurance is taken only once the whole question has been heard.
    const probe = session.signing?.probe?.kind;
    const choosing = session.signing?.phase === "consent" && !probe;
    const openFact = probe === "insurance_why" ? "insurance" : (session.facts[session.factIndex]?.factId ?? null);
    const factId = choosing ? null : openFact;
    const whatIfVerdict = isWhatIf(session) ? graded.result.state.ledger.findLast((turn) => turn.speaker === "borrower")?.verdict : null;
    // On a probe the number grader is looking at the previous fact. The reducer records the reason separately.
    const verdict = probe ? "question" : (whatIfVerdict ?? graded.grade.verdict);
    const declined = graded.result.state.status === "declined";
    const counted = declined || !(window.overSamjha && (choosing || probe || AGAINST_HER.has(verdict)));
    if (!counted) {
      this.deps.log?.({ type: "heard", verdict, heard: "", factId, overSamjha: true, ms: this.clockMs - startedAt, level: this.levelOf(window.fromMs, window.toMs), counted });
      this.overlaps += 1;
      if (this.overlaps > MAX_OVERLAPS) {
        this.dispatch({ type: "unheard", atMs: this.clockMs });
        return;
      }
      await this.say(this.againLines("repeat"), false);
      return;
    }
    this.overlaps = 0;
    this.session = graded.result.state;
    this.deps.log?.({
      type: "heard",
      verdict,
      heard: graded.heard,
      factId,
      overSamjha: window.overSamjha,
      ms: this.clockMs - startedAt,
      level: this.levelOf(window.fromMs, window.toMs),
      counted,
      ...(choosing && { choice: graded.result.state.signing?.insurance }),
      ...(probe && { probe }),
    });
    const closing = graded.result.state.status !== "active";
    const spoken = graded.result.say.length > 0 ? graded.result.say : this.lastSay;
    await this.say(this.retainWhatIf(session, spoken), closing);
  }

  /** The recorded explanation and question of the term she is on: what is said when new speech cannot be made. */
  private recordedTeaching(): Uint8Array | null {
    const parts = this.teaching().map((item) => this.recorded(item));
    return parts.length > 0 ? join(parts.filter((part): part is Uint8Array => part !== null)) : null;
  }

  /** R-TEL-8: a clip, or guarded speech from the server's own text; when neither exists, the nearest recorded line. */
  private async audioOf(item: SayItem, alone: boolean): Promise<{ audio: Uint8Array | null; fallback: boolean }> {
    const { lang, clip, speak } = this.deps;
    const session = this.session;
    const recorded = this.recorded(item);
    if (recorded || this.isSeedLine(item)) {
      return { audio: recorded, fallback: false };
    }
    const text = session ? sayItemText(item, session) : "";
    if (speak && text !== "" && forbiddenSpeech(text) === null) {
      const audio = await speak(text, lang).catch(() => null);
      if (audio) {
        return { audio, fallback: false };
      }
    }
    if (item.kind === "readback") {
      return { audio: clip(lang, "say_again"), fallback: true };
    }
    if (session && session.status !== "active") {
      // A last word that cannot be spoken: she is told a person will go through it with her.
      return { audio: clip(lang, PERSON_LINE), fallback: true };
    }
    if (this.exactQuestionOpen()) return { audio: null, fallback: true };
    // A second explanation that cannot be spoken is the recorded one again. An answer
    // from the record is left out: the lines after it already ask her to go on.
    return { audio: alone ? this.recordedTeaching() : null, fallback: true };
  }

  private async say(items: SayItem[], closing: boolean, opening = false): Promise<void> {
    if (this.state.phase === "ended" || (!closing && this.state.endReason === "asked_for_person")) {
      return;
    }
    // R-TEL-16: a call's first words. Not saved with the question, so a picked-up call does not repeat it.
    const notice = opening ? this.deps.clip(this.deps.lang, NOTICE_LINE) : null;
    const parts: Uint8Array[] = notice ? [notice] : [];
    let fallback = false;
    for (const item of items) {
      const made = await this.audioOf(item, items.length === 1);
      if (!closing && this.exactQuestionOpen() && item === items.at(-1) && !made.audio) {
        if (this.phase === "ended" || this.state.endReason === "asked_for_person") return;
        // The usual fallback would ask about the previous fact instead of this question.
        this.dispatch({ type: "unheard", atMs: this.clockMs });
        return;
      }
      fallback ||= made.fallback;
      if (made.audio) {
        parts.push(made.audio);
      }
    }
    const audio = join(parts);
    this.lastSay = items;
    this.closing = closing;
    // Saved before it is spoken: a stream that drops mid-line comes back to this question.
    await this.save(null);
    if (!closing && this.state.endReason === "asked_for_person") return;
    const lines = [...(notice ? [NOTICE_LINE] : []), ...items.map((item) => (item.kind === "fixed" ? item.lineId : item.kind))];
    this.playSpeech(audio, lines, closing, fallback, notice?.length ?? 0);
  }

  private playSpeech(audio: Uint8Array, lines: string[], closing: boolean, fallback: boolean, holdSamples = 0): void {
    this.deps.log?.({ type: "said", lines, closing, fallback });
    this.queued = audio;
    const signing = this.session?.signing;
    // The reducer needs the last silence to close the optional reason without undoing her choice.
    const gradeSilence = signing?.probe?.kind === "insurance_why" && (signing.insurance === "chosen" || signing.insurance === "not_chosen");
    this.dispatch({ type: "say", atMs: this.clockMs, durationMs: Math.round(audio.length * MS_PER_SAMPLE),
      closing, holdMs: Math.round(holdSamples * MS_PER_SAMPLE), gradeSilence });
  }

  private async seal(reason: EndReason): Promise<void> {
    const outcome = await this.save(reason);
    this.deps.log?.({ type: "ended", reason, outcome });
  }

  private recordKey(): string {
    return `${STORE_PREFIX.call}${this.deps.callId}`;
  }

  private async load(): Promise<CallRecord | null> {
    const raw = await this.deps.store.get(this.recordKey());
    if (!raw) {
      return null;
    }
    try {
      const record = JSON.parse(raw) as CallRecord;
      return record.version === 1 ? record : null;
    } catch {
      return null;
    }
  }

  private async save(endReason: EndReason | null): Promise<CallOutcome> {
    const session = this.session;
    if (!session) {
      return "not_finished";
    }
    const cutShort = endReason !== null && session.status === "active";
    const outcome: CallOutcome = cutShort ? "not_finished" : session.status;
    const record: CallRecord = {
      version: 1,
      callId: this.deps.callId,
      session,
      lastSay: this.lastSay,
      closing: this.closing,
      pendingEnd: endReason === null && this.closing ? (this.state.endReason ?? "finished") : null,
      outcome,
      endReason,
      streams: this.streams,
      updatedAt: this.deps.now(),
    };
    await this.deps.store.set(this.recordKey(), JSON.stringify(record), RECORD_TTL_SEC);
    await savePhoneEnding(this.deps.store, record);
    return outcome;
  }
}
