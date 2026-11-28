import type {
  CoachingFlag,
  FactProgress,
  Lang,
  Loan,
  SessionStatus,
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
  ledger: Turn[];
  ledgerValid: boolean;
  /** HMAC of the ledger head under the server secret. */
  ledgerSeal?: string;
}

/** One thing for the client to speak, already resolved to text. */
export interface Prompt {
  text: string;
  /** Static pre-rendered audio, when the line is fixed. Otherwise call /api/tts. */
  audioUrl: string | null;
  lang: Lang;
}

export interface SessionResponse {
  token: string;
  view: SessionView;
  prompts: Prompt[];
  officerNote: string | null;
  lastVerdict: Verdict | null;
}

// POST /api/session
export interface CreateSessionRequest {
  loanId: string;
  lang: Lang;
}

// POST /api/turn — multipart/form-data with fields:
//   token   (required)
//   audio   recorded answer (webm/opus or wav), OR
//   text    transcript from browser speech recognition or typed fallback, OR
//   sample  id of a bundled sample answer (see GET /api/samples)
export type TurnResponse = SessionResponse & {
  heard: string;
  asrProvider: string;
};

// GET /api/samples?fact=instalment&lang=bho
export interface SampleAnswer {
  id: string;
  label: string;
  kind: "correct" | "wrong" | "coached" | "unsure";
  text: string;
  audioUrl: string | null;
}

// POST /api/release
export interface ReleaseRequest {
  token: string;
}
export interface ReleaseResponse {
  released: boolean;
  reason: string;
  ledgerHead: string | null;
  ledgerSeal?: string;
  /** "unavailable" when this process had no record of the session (restart or another instance). */
  replayCheck?: "unavailable";
}

// POST /api/tts  { text, lang }  → audio bytes, or 503 { error: "key not set" }

// GET /api/health
export interface HealthResponse {
  ok: true;
  mode: "keyless" | "keyed";
  providers: {
    asr: ProviderStatus;
    tts: ProviderStatus;
    llm: ProviderStatus;
    coaching: ProviderStatus;
  };
}
