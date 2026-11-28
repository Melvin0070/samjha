import type { Verdict } from "@/core/types";
import type { ListenMode, SampleAnswer, SessionView } from "@/lib/api-types";

export type Turn = "connecting" | "samjha" | "her" | "listening" | "thinking" | "done";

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
  officerNote: string | null;
  notice: string | null;
  /** The live voice dropped and can be reconnected. */
  dropped: boolean;
  holdStart: () => void;
  holdEnd: () => void;
  reconnect: () => void;
  answerWithSample: (sample: SampleAnswer) => void;
  answerWithText: (text: string) => void;
}
