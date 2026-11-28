// Minimal Web Speech API types: lib.dom in this TypeScript version ships none.
interface RecognitionAlternative {
  transcript: string;
}
interface RecognitionResult {
  readonly length: number;
  readonly isFinal: boolean;
  [index: number]: RecognitionAlternative;
}
interface RecognitionResultList {
  readonly length: number;
  [index: number]: RecognitionResult;
}
interface RecognitionEvent extends Event {
  results: RecognitionResultList;
}
interface RecognitionErrorEvent extends Event {
  error: string;
}
interface Recognition extends EventTarget {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((event: RecognitionEvent) => void) | null;
  onerror: ((event: RecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
}
type RecognitionCtor = new () => Recognition;

const RECOGNITION_LANG = "hi-IN";

function recognitionCtor(): RecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: RecognitionCtor;
    webkitSpeechRecognition?: RecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function browserRecognitionAvailable(): boolean {
  return recognitionCtor() !== null;
}

export class RecognitionDeniedError extends Error {
  constructor() {
    super("Browser speech recognition was not allowed");
    this.name = "RecognitionDeniedError";
  }
}

export interface Listening {
  /** Resolves with everything heard; "" for silence. */
  finish(): Promise<string>;
  cancel(): void;
}

export function startBrowserRecognition(): Listening {
  const Ctor = recognitionCtor();
  if (!Ctor) throw new Error("Speech recognition is not available in this browser");
  const rec = new Ctor();
  rec.lang = RECOGNITION_LANG;
  rec.continuous = true;
  rec.interimResults = false;
  rec.maxAlternatives = 1;

  const parts: string[] = [];
  let failure: Error | null = null;
  let ended = false;
  let resolveEnd: () => void = () => undefined;
  const endPromise = new Promise<void>((resolve) => {
    resolveEnd = resolve;
  });

  rec.onresult = (event) => {
    parts.length = 0;
    for (const result of Array.from(event.results as ArrayLike<RecognitionResult>)) {
      if (result.isFinal && result.length > 0) parts.push(result[0].transcript);
    }
  };
  rec.onerror = (event) => {
    if (event.error === "not-allowed" || event.error === "service-not-allowed") {
      failure = new RecognitionDeniedError();
    } else if (event.error !== "no-speech" && event.error !== "aborted") {
      failure = new Error(`Speech recognition failed: ${event.error}`);
    }
  };
  rec.onend = () => {
    ended = true;
    resolveEnd();
  };
  rec.start();

  return {
    async finish() {
      if (!ended) rec.stop();
      await endPromise;
      if (failure) throw failure;
      return parts.join(" ").trim();
    },
    cancel() {
      rec.abort();
    },
  };
}
