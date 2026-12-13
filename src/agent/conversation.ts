import type { Verdict } from "@/core/types";
import type { ListenMode, SampleAnswer, SessionView } from "@/lib/api-types";

export type Turn = "connecting" | "samjha" | "her" | "listening" | "thinking" | "done";

/** How the server judged the last answer, for the officer's side only (R-VOICE-11). */
export interface Judgement {
  reason: string;
  checkMs: number;
  timings: { hearMs: number; gradeMs: number; linesMs: number };
}

export interface Reading {
  provider: string;
  text: string;
}

/** What the conversation screen needs, whether the voice is live or recorded. */
export interface Conversation {
  view: SessionView;
  token: string;
  turn: Turn;
  mode: ListenMode;
  channel: "live" | "recorded";
  caption: string | null;
  heard: string | null;
  readings: Reading[];
  lastVerdict: Verdict | null;
  judge: Judgement | null;
  officerNote: string | null;
  notice: string | null;
  /** The live voice dropped and can be reconnected. */
  dropped: boolean;
  holdStart: () => void;
  holdEnd: () => void;
  reconnect: () => void;
  /** One tap from the open microphone to hold-to-talk, at the same question. */
  switchToHold?: () => void;
  answerWithSample: (sample: SampleAnswer) => void;
  answerWithText: (text: string) => void;
}
