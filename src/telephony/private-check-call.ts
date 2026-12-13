import { forbiddenSpeech } from "@/core/forbidden-speech";
import { isEcho } from "@/core/grader-checks";
import { SEED_LOAN } from "@/core/loan";
import { needText, privateTarget, readSayBack, readStillWants, SEED_HOUSEHOLD } from "@/core/need";
import type { Lang } from "@/core/types";
import { readYesNo } from "@/core/yes-no";
import { concat, FRAME_MS, FRAME_SAMPLES, mulawDecode, TEL_RATE, wavOf } from "./audio";
import { CALLBACK_UNAVAILABLE_LINE } from "./callback-unavailable";
import type { Line } from "./call";
import { DEFAULT_FLOW, KEY_PERSON } from "./call-flow";
import { lineClip } from "./clips";
import { NOTICE_LINE } from "./notice";
import { Vad } from "./vad";

const STEPS = ["privacy", "still_wants", "no_extra_fee", "household_total"] as const;
export type PrivateStep = typeof STEPS[number];
export type PrivateOutcome = { result: "confirmed" } | { result: "referred"; step: PrivateStep };

interface PrivateCallDeps {
  lang: Lang;
  line: Line;
  speak: (text: string, lang: Lang) => Promise<Uint8Array | null>;
  /** The worker supplies one reading from each independently identified provider. */
  hear: (clip: Blob, lang: Lang) => Promise<readonly string[]>;
  finish: (outcome: PrivateOutcome) => Promise<void>;
}

type Stage = "new" | "opening" | "asking" | "listening" | "reading" | "finishing" | "closing" | "ended";

const LINES: Record<Lang, { privacy: string; noExtraFee: string; confirmed: string; referred: string }> = {
  hi: {
    privacy: "स्पीकर बंद रखिए और फोन कान पर लगाइए या हेडफोन लगाइए। क्या आप अभी अकेले और बिना स्पीकर के बात कर सकती हैं? हाँ या नहीं बोलिए।",
    noExtraFee: "क्या आप पुष्टि करती हैं कि इस लोन के लिए किसी ने आपसे अतिरिक्त पैसे नहीं माँगे? हाँ या नहीं बोलिए।",
    confirmed: "धन्यवाद। डेमो की जाँच पूरी हुई।",
    referred: "डेमो में आपकी बात ब्रांच की समीक्षा के लिए दर्ज हुई। मदद के लिए अपनी शाखा से बात कीजिए।",
  },
  bho: {
    privacy: "स्पीकर बंद रखीं आ फोन कान पर लगाईं भा हेडफोन लगाईं। का रउआ अबहीं अकेले आ बिना स्पीकर के बात कर सकत बानी? हँ चाहे ना बोलीं।",
    noExtraFee: "का ई सही बा कि ई लोन खातिर केहू रउआ से अतिरिक्त पइसा ना मँगलस? हँ चाहे ना बोलीं।",
    confirmed: "धन्यवाद। डेमो के जाँच पूरा भइल।",
    referred: "डेमो में रउआ बात ब्रांच के समीक्षा खातिर दर्ज भइल। मदद खातिर अपनी शाखा से बात करीं।",
  },
  mai: {
    privacy: "स्पीकर बन्द राखू आ फोन कान पर लगाउ वा हेडफोन लगाउ। की अहाँ एखन असगरे आ बिना स्पीकरक गप कऽ सकैत छी? हँ वा नहि बाजू।",
    noExtraFee: "की ई ठीक अछि जे एहि लोन लेल कियो अहाँसँ अतिरिक्त पाइ नहि माँगलक? हँ वा नहि बाजू।",
    confirmed: "धन्यवाद। डेमोक जाँच पूरा भेल।",
    referred: "डेमोमे अहाँक बात ब्रांचक समीक्षा लेल दर्ज भेल। मदतिक लेल अपन शाखा सँ गप करू।",
  },
};

const PROVIDER_DEADLINE_MS = 10_000;
const SEAL_DEADLINE_MS = 5_000;
const ECHO_TAIL_FRAMES = 12;
const MS_PER_SECOND = 1000;
const WITNESSES = 2;
const PLAIN_YES = /^(?:हाँ|हां|हँ|हा|हओ|yes|haan|han|haa)(?:\s+(?:जी|ji))?[.!।]?$/iu;
const DENIAL = /(?:^|\s)(?:नहीं|नही|नहि|ना|नै|नइखे|न|not|no|never|nahi|nahin)(?=$|\s|[.!,।?])/iu;

async function bounded<T>(action: () => Promise<T>, ms: number): Promise<T | null> {
  let timer: NodeJS.Timeout | undefined;
  const deadline = new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), ms).unref(); });
  try {
    return await Promise.race([Promise.resolve().then(action).catch(() => null), deadline]);
  } finally {
    clearTimeout(timer);
  }
}

function question(lang: Lang, step: PrivateStep): string {
  switch (step) {
    case "privacy": return LINES[lang].privacy;
    case "still_wants": return needText(lang, SEED_LOAN, "stillWants");
    case "no_extra_fee": return LINES[lang].noExtraFee;
    case "household_total": return needText(lang, SEED_LOAN, "householdTotal", null, SEED_HOUSEHOLD);
  }
}

function clearsStep(lang: Lang, step: PrivateStep, readings: readonly string[]): boolean {
  if (readings.length !== WITNESSES) return false;
  if (step === "household_total") {
    const line = question(lang, step);
    const target = privateTarget(step, SEED_HOUSEHOLD);
    return readings.every((text) => !DENIAL.test(text.normalize("NFC")) && !isEcho(text, [line]) && readSayBack(text, target) === "right");
  }
  const reader = step === "still_wants" ? readStillWants : readYesNo;
  return readings.every((text) => PLAIN_YES.test(text.normalize("NFC").trim()) && reader(text) === "yes");
}

export class PrivateCheckCall {
  private stage: Stage = "new";
  private stepIndex = 0;
  private mark = 0;
  private timer?: NodeJS.Timeout;
  private checkpoint?: { name: string; next: () => void };
  private work: Promise<void> = Promise.resolve();
  private transportClosed = false;
  private vad = new Vad();
  private frames: Int16Array[] = [];
  private pending = new Int16Array(0);
  private speechStart: number | null = null;
  private settleFrames = 0;

  constructor(private readonly deps: PrivateCallDeps) {}

  get phase(): "speaking" | "ended" {
    return this.stage === "ended" ? "ended" : "speaking";
  }

  private get step(): PrivateStep {
    return STEPS[this.stepIndex];
  }

  start(): Promise<void> {
    if (this.stage !== "new") return this.work;
    this.stage = "opening";
    const notice = lineClip(this.deps.lang, NOTICE_LINE);
    if (notice?.length) this.play(notice, () => this.ask(), () => this.refer());
    else this.refer();
    return this.work;
  }

  played(mark: string): void {
    const checkpoint = this.checkpoint;
    if (checkpoint?.name !== mark) return;
    this.clearTimer();
    checkpoint.next();
  }

  key(digit: string): void {
    if (digit === KEY_PERSON) this.refer();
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
    if (this.stage === "closing") this.end();
    else this.refer();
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
        this.setTimer(() => this.refer(), DEFAULT_FLOW.maxAnswerMs);
      }
      if (voice?.type === "end" && this.speechStart !== null) {
        this.read(voice.atMs);
        break;
      }
      const expiresAt = this.speechStart === null ? DEFAULT_FLOW.silenceMs : this.speechStart + DEFAULT_FLOW.maxAnswerMs;
      if (elapsed >= expiresAt) this.refer();
    }
    if (this.stage === "listening") this.pending = samples.slice(offset);
  }

  private ask(): void {
    this.stage = "asking";
    this.work = this.say(question(this.deps.lang, this.step)).then((audio) => {
      if (this.stage !== "asking") return;
      if (audio?.length) this.play(audio, () => this.listen(), () => this.refer());
      else this.refer();
    });
  }

  private listen(): void {
    this.stage = "listening";
    // A playback checkpoint can precede the last of the echo at the handset.
    this.settleFrames = ECHO_TAIL_FRAMES;
    this.setTimer(() => this.refer(), DEFAULT_FLOW.silenceMs);
  }

  private read(endedAt: number): void {
    this.clearTimer();
    this.stage = "reading";
    const from = Math.max(0, (this.speechStart ?? 0) - DEFAULT_FLOW.preRollMs);
    const pcm = concat(this.frames.slice(Math.floor(from / FRAME_MS), Math.ceil(endedAt / FRAME_MS)));
    this.clearAudio();
    const audio = new Blob([wavOf(pcm, TEL_RATE)], { type: "audio/wav" });
    this.work = bounded(() => this.deps.hear(audio, this.deps.lang), PROVIDER_DEADLINE_MS).then((readings) => {
      if (this.stage !== "reading") return;
      if (!readings || !clearsStep(this.deps.lang, this.step, readings)) {
        this.refer();
      } else if (this.stepIndex + 1 === STEPS.length) {
        this.finish({ result: "confirmed" });
      } else {
        this.stepIndex += 1;
        this.ask();
      }
    });
  }

  private refer(): void {
    this.finish({ result: "referred", step: this.step });
  }

  private finish(outcome: PrivateOutcome): void {
    if (this.stage === "finishing" || this.stage === "closing" || this.stage === "ended") return;
    this.stage = "finishing";
    this.clearTimer();
    this.clearAudio();
    if (!this.transportClosed) {
      try { this.deps.line.clear(); } catch { this.transportClosed = true; }
    }
    this.work = bounded(async () => { await this.deps.finish(outcome); return true; }, SEAL_DEADLINE_MS).then(async (verified) => {
      if (this.transportClosed) { this.end(); return; }
      const { lang } = this.deps;
      this.stage = "closing";
      const text = LINES[lang][outcome.result];
      const closing = verified ? await this.say(text) : lineClip(lang, CALLBACK_UNAVAILABLE_LINE);
      if (this.transportClosed) return;
      if (closing?.length) this.play(closing, () => this.end(), () => this.end());
      else this.end();
    });
  }

  private say(text: string): Promise<Uint8Array | null> {
    if (forbiddenSpeech(text)) return Promise.resolve(null);
    return bounded(() => this.deps.speak(text, this.deps.lang), PROVIDER_DEADLINE_MS);
  }

  private play(audio: Uint8Array, next: () => void, noAck: () => void): void {
    const name = `private-${++this.mark}`;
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
    this.stage = "ended";
    this.clearTimer();
    if (this.transportClosed) return;
    this.transportClosed = true;
    this.deps.line.hangup();
  }
}
