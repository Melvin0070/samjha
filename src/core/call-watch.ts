// The server's own watch on the live call (R-GUARD-8). It sees every event of
// the call, whoever asked the model to speak, and decides from the model's
// transcript whether that speech may stand. Pure: the caller owns the connection.

import { earlySpeechFault, speechFault, type SpokenLine } from "./guard";

/** The lines of one turn, as the server handed them over. */
export interface TurnLines {
  lines: SpokenLine[];
  /** Ledger length when the lines were written; an older hand-over never replaces a newer one. */
  seq: number;
}

/** The parts of a realtime event the watch reads. */
export interface CallEvent {
  type?: string;
  delta?: string;
  transcript?: string;
  session?: { instructions?: string };
  response?: { status?: string };
}

const NO_LINES = "spoke when the server had given it no lines";

export class CallWatch {
  private current: TurnLines | null;
  /** The newest turn ever handed over, kept even while the watch is locked. */
  private newest: number;
  private soFar = "";
  private finished: string | null = null;
  private judged = false;
  private readonly read: (instructions: string) => TurnLines | null;

  /**
   * `read` returns the lines in a session's instructions only when the server
   * signed them; anything else locks the watch until signed lines arrive.
   */
  constructor(read: (instructions: string) => TurnLines | null, initial: TurnLines | null) {
    this.read = read;
    this.current = initial;
    this.newest = initial?.seq ?? -1;
  }

  /** Why the speech now under way must be stopped, or null. At most one reason per response. */
  onEvent(event: CallEvent): string | null {
    switch (event.type) {
      case "session.updated":
        this.adopt(event.session?.instructions ?? "");
        return null;
      case "response.created":
        this.soFar = "";
        this.finished = null;
        this.judged = false;
        return null;
      case "response.output_audio_transcript.delta":
        this.soFar += event.delta ?? "";
        return this.judge(this.early(this.soFar));
      case "response.output_audio_transcript.done":
        this.finished = event.transcript ?? "";
        return null;
      case "response.done":
        // A response she or the browser cut short is not judged for what it left out.
        return event.response?.status === "completed" && this.finished !== null ? this.judge(this.whole(this.finished)) : null;
      default:
        return null;
    }
  }

  private adopt(instructions: string): void {
    const handed = this.read(instructions);
    if (handed === null) {
      this.current = null;
    } else if (handed.seq >= this.newest) {
      // Locked or not, an older hand-over is a replay and never comes back.
      this.current = handed;
      this.newest = handed.seq;
    }
  }

  private judge(fault: string | null): string | null {
    if (fault === null || this.judged) {
      return null;
    }
    this.judged = true;
    return fault;
  }

  private lines(): SpokenLine[] | null {
    return this.current && this.current.lines.length > 0 ? this.current.lines : null;
  }

  private early(spoken: string): string | null {
    const lines = this.lines();
    if (lines === null) {
      return spoken.trim() === "" ? null : NO_LINES;
    }
    return earlySpeechFault(spoken, lines);
  }

  /** The turn's lines, or its closing question said again on its own (the nudge after a silence). */
  private whole(spoken: string): string | null {
    const lines = this.lines();
    if (lines === null) {
      return spoken.trim() === "" ? null : NO_LINES;
    }
    const fault = speechFault(spoken, lines);
    if (fault === null) {
      return null;
    }
    return speechFault(spoken, lines.slice(-1)) === null ? null : fault;
  }
}
