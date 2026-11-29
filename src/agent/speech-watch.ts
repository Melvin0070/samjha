import { earlySpeechFault, speechFault } from "@/core/guard";
import type { Prompt } from "@/lib/api-types";

/** Speech that cannot stand, and the checked lines to play in its place. */
export interface SpeechFault {
  reason: string;
  lines: Prompt[];
}

/**
 * Holds the lines the voice was asked to say and judges its transcript against
 * them. A response is judged once: after a fault or a stop, whatever transcript
 * still arrives for it is ignored.
 */
export class SpeechWatch {
  private expected: Prompt[] | null = null;

  expect(lines: Prompt[]): void {
    this.expected = lines;
  }

  /** She interrupted or the speech was stopped: the rest of that response is not judged. */
  clear(): void {
    this.expected = null;
  }

  /** R-GUARD-7: the transcript so far, while the voice is still speaking. */
  heardSoFar(text: string): SpeechFault | null {
    return this.judge(text, earlySpeechFault);
  }

  /** R-GUARD-5, R-GUARD-6: the whole transcript, when the voice has finished. */
  heardAll(text: string): SpeechFault | null {
    const fault = this.judge(text, speechFault);
    this.expected = null;
    return fault;
  }

  private judge(text: string, check: (spoken: string, lines: readonly Prompt[]) => string | null): SpeechFault | null {
    const lines = this.expected;
    const reason = lines ? check(text, lines) : null;
    if (reason === null || !lines) {
      return null;
    }
    this.expected = null;
    return { reason, lines };
  }
}
