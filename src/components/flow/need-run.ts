import type { NeedHeard, NeedQuestions } from "@/app/api/need/route";
import type { NeedQuestion } from "@/core/need";
import type { Prompt } from "@/lib/api-types";

// R-NEED-10: the four application questions, asked one after another with no button. Everything that
// touches the browser is handed in, so the order of events can be tested without a microphone.

/** Her words stay on screen this long before the next question, so the officer can stop a wrong one. */
export const SHOW_HEARD_MS = 2500;
/** A question is asked again once; after this many misses it waits for a tap or typing. */
export const MAX_MISSES = 2;

export type NeedStage = "opening" | "speaking" | "listening" | "checking" | "heard" | "waiting";
export type WaitReason = "by_hand" | "no_mic" | "silence" | "unclear";

/** One turn at the microphone. A null clip means nothing was said. */
export type NeedTurn = { clip: Blob | null };

export interface NeedRunDeps {
  play: (line: Prompt) => Promise<unknown>;
  /** Opens the microphone if it is not open; false when it cannot be used. */
  openMic: () => Promise<boolean>;
  closeMic: () => void;
  listen: (byHand: boolean) => Promise<NeedTurn>;
  send: (question: NeedQuestion, answer: Blob) => Promise<NeedHeard>;
  pause: (ms: number) => Promise<void>;
  onStage: (stage: NeedStage, index: number) => void;
  onHeard: (question: NeedQuestion, result: NeedHeard) => void;
  onWait: (reason: WaitReason) => void;
  onDone: () => void;
}

export interface NeedRunStart {
  index: number;
  /** She answers between two taps: every question waits for the first tap. */
  byHand: boolean;
  /** The question was already asked and the officer has just tapped to take her answer. */
  tapped?: boolean;
}

export async function runNeed(asked: NeedQuestions, start: NeedRunStart, deps: NeedRunDeps, signal: AbortSignal): Promise<void> {
  let { index } = start;
  let tapped = start.tapped ?? false;
  let misses = 0;
  let line = asked.questions[index]?.prompt;

  const wait = (reason: WaitReason) => {
    deps.closeMic();
    deps.onStage("waiting", index);
    deps.onWait(reason);
  };

  while (line) {
    const current = asked.questions[index];
    if (!current) return;

    const ready = start.byHand && !tapped ? false : await deps.openMic();
    if (signal.aborted) return;
    if (!tapped) {
      deps.onStage("speaking", index);
      await deps.play(line);
      if (signal.aborted) return;
    }
    if (!ready) {
      wait(start.byHand && !tapped ? "by_hand" : "no_mic");
      return;
    }

    deps.onStage("listening", index);
    const turn = await deps.listen(start.byHand);
    if (signal.aborted) return;
    tapped = false;

    let result: NeedHeard | null = null;
    if (turn.clip) {
      deps.onStage("checking", index);
      result = await deps.send(current.question, turn.clip);
      if (signal.aborted) return;
      if (result.heard !== "") deps.onHeard(current.question, result);
    }

    if (!result || result.again) {
      misses += 1;
      const unclear = result !== null && result.heard !== "";
      if (start.byHand || misses >= MAX_MISSES) {
        wait(unclear ? "unclear" : "silence");
        return;
      }
      line = unclear ? asked.amountAgain : current.prompt;
      continue;
    }

    deps.onStage("heard", index);
    await deps.pause(SHOW_HEARD_MS);
    if (signal.aborted) return;
    index += 1;
    misses = 0;
    line = asked.questions[index]?.prompt;
  }
  deps.closeMic();
  deps.onDone();
}
