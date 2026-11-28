import type { FactId } from "@/core/types";

export type StoryStep = "correct" | "wrong" | "coached" | "unsure" | "misheard";

export interface Story {
  id: string;
  title: string;
  blurb: string;
  /** Her answers per fact, in order; once a list runs out she answers correctly. */
  script: Partial<Record<FactId, readonly StoryStep[]>>;
}

/** Recorded conversations for running with no keys (R-RUN-2). */
export const STORIES: readonly Story[] = [
  {
    id: "guarded",
    title: "hard case",
    blurb: "Wrong figure, misheard figure, prompting, and \"don't know\".",
    script: {
      cash_in_hand: ["wrong"],
      instalment: ["misheard"],
      total: ["unsure"],
      insurance: ["coached"],
    },
  },
  {
    id: "clean",
    title: "clean pass",
    blurb: "She says all six terms back correctly.",
    script: {},
  },
];
