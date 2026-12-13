import type {
  CoachingFlag,
  FactProgress,
  Lang,
  Loan,
  SessionStatus,
  SigningProgress,
  StatedNeed,
  Turn,
  Verdict,
} from "@/core/types";
import type { ProviderStatus } from "@/providers/types";

/**
 * The server is stateless: the whole session travels in `token`, an opaque
 * HMAC-signed blob. The client can read `view` but cannot forge progress.
 */
export interface SessionView {
  id: string;
  loan: Loan;
  lang: Lang;
  status: SessionStatus;
  factIndex: number;
  facts: FactProgress[];
  coachingFlags: CoachingFlag[];
  reviewReason: string | null;
  signing?: SigningProgress;
  ledger: Turn[];
  ledgerValid: boolean;
  /** True once any answer was not her recorded voice (R-REL-4). */
  demo: boolean;
  /** HMAC of the ledger head under the server secret. */
  ledgerSeal?: string;
}

/** One thing for the client to speak, already resolved to text. */
export interface Prompt {
  text: string;
  /** Static pre-rendered audio, when the line is fixed. Otherwise call /api/tts. */
  audioUrl: string | null;
  lang: Lang;
  /** Whether the voice model must say the text as written or may put it in its own words. */
  freedom: "verbatim" | "rephrase";
  /** Short-lived proof of a server-issued prompt for the checked playback path. */
  audioTicket?: string;
}

/** How the browser should take her next turn. */
export type ListenMode = "open" | "hold";

export interface SessionResponse {
  token: string;
  view: SessionView;
  prompts: Prompt[];
  officerNote: string | null;
  lastVerdict: Verdict | null;
  /** "hold" after a second voice on this fact (R-FAIL-8). */
  mode: ListenMode;
}

// POST /api/session
export interface CreateSessionRequest {
  loanId: string;
  lang: Lang;
  /** Omitting uses the original six-term demonstration for existing recordings. */
  flow?: "signing";
  /** Signing only: also ask the what-if, why and why-not questions (R-FACT-8). Off until a channel has their clips. */
  understanding?: boolean;
  /** Signing only: her answers before sanction; the amount question is asked when the loan is larger (R-NEED-2). */
  need?: StatedNeed;
  /** A signed identity result from `POST /api/identity/result`; the server copies it into the session (ADR 0012). */
  identity?: string;
}

// POST /api/turn — multipart/form-data with fields:
//   token   (required)
//   audio   her answer clip cut from the microphone buffer (16 kHz wav), OR
//   text    the officer's typed fallback, OR
//   sample  id of a bundled sample answer (see GET /api/samples)
export type TurnResponse = SessionResponse & {
  heard: string;
  asrProvider: string;
  /** Each recogniser's reading of the answer. */
  sources: { provider: string; text: string }[];
  /**
   * "server" when this turn's lines were handed to the call for the server's watch (R-GUARD-8).
   * It says the lines arrived, not that a watch is still attached: one that failed to attach or
   * lost its connection is not known here.
   */
  speechCheck: "server" | "browser";
  /** The grader's reason for this verdict, in English, for the officer's side (R-VOICE-11). */
  reason: string;
  /** Server time from receiving the answer to having the verdict and lines. */
  checkMs: number;
  /** Where `checkMs` went: the recognisers, the meaning check, and writing the lines to speak. */
  timings: { hearMs: number; gradeMs: number; linesMs: number };
};

// POST /api/ask — multipart/form-data: token, and audio (her question) or text
export interface AskResponse {
  /** Her question as it was heard or typed. */
  heard: string;
  /** Each recogniser's reading, when the question was spoken. */
  sources: { provider: string; text: string }[];
  /** Which part of the record the answer came from; "unclear" when she is asked to say it again. */
  topic: string;
  /** The answer to speak, from her own loan record only (R-ASK-1). */
  answer: Prompt;
  answerEn: string;
}

// POST /api/realtime  { token, sdp }
export interface RealtimeResponse {
  /** The voice model's SDP answer. */
  sdp: string;
  /** The session token re-issued with the call it is now on. */
  token: string;
  /** Whether the server started its own watch on this call's speech (R-GUARD-8). */
  speechCheck: "server" | "browser";
}

// GET /api/samples?fact=instalment&lang=bho
export interface SampleAnswer {
  id: string;
  label: string;
  kind: "correct" | "wrong" | "coached" | "unsure";
  text: string;
  /** Second recogniser's cached reading, when it differs from `text`. */
  altText?: string;
  audioUrl: string | null;
}

// POST /api/release
export interface ReleaseRequest {
  token: string;
  /** The account the lender is about to pay into; must equal the one bound at signing. */
  payoutAccount?: string;
  /** A confirmed sanction-letter review whose figures must equal the signed terms. */
  documentId?: string;
}
export interface ReleaseResponse {
  released: boolean;
  reason: string;
  /** True when some answer was a sample or typed, so nothing real may be disbursed on it (R-REL-4). */
  demo?: boolean;
  ledgerHead: string | null;
  ledgerSeal?: string;
  /** "unavailable" when this process had no record of the session (restart or another instance). */
  replayCheck?: "unavailable";
}

// POST /api/tts  { text, lang }  → audio bytes, or 503 { error: "key not set" }

// GET /api/health
export interface HealthResponse {
  ok: true;
  store: { kind: "memory" | "redis"; available: boolean };
  mode: "keyless" | "keyed";
  providers: {
    asr: ProviderStatus;
    tts: ProviderStatus;
    llm: ProviderStatus;
    coaching: ProviderStatus;
    realtime: ProviderStatus;
    guard: ProviderStatus;
  };
}
