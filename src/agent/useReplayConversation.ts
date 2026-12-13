"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { sampleId } from "@/core/samples";
import { signingSample } from "@/core/signing-samples";
import type { FactId, Lang } from "@/core/types";
import type { SampleAnswer, SessionResponse } from "@/lib/api-types";
import type { TurnInput } from "@/client/api";
import { playShared } from "@/client/audio";
import { usePlayer } from "@/client/usePlayer";
import type { Conversation, Turn } from "./conversation";
import type { Story, StoryStep } from "./stories";
import { useTurns } from "./useTurns";

const PAUSE_BEFORE_ANSWER_MS = 500;

function clipFor(factId: FactId, lang: Lang, step: StoryStep): { id: string; audioUrl: string } {
  // The misheard answer is the correct recording; only one cached reading of it differs.
  const spoken = step === "misheard" ? "correct" : step;
  const id = step === "misheard" ? `${factId}.${lang}.misheard` : sampleId(factId, lang, step);
  return { id, audioUrl: `/audio/samples/${sampleId(factId, lang, spoken)}.mp3` };
}

function pause(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    // Removed when the pause ends, as the signal lasts the whole conversation.
    const onAbort = () => {
      window.clearTimeout(id);
      resolve();
    };
    const id = window.setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

/**
 * Plays a recorded conversation with no keys: Samjha's committed lines, her
 * committed answers, and the real guard and grader on every turn (R-RUN-2).
 * With no story the officer answers from the sample tray.
 */
export function useReplayConversation(
  initial: SessionResponse,
  story: Story | null,
  startNotice: string | null,
): Conversation {
  const turns = useTurns(initial);
  const { post, setNotice } = turns;
  const player = usePlayer();
  const { play, skip } = player;
  const [answering, setAnswering] = useState(false);
  const lang = initial.view.lang;
  const startNoticeRef = useRef(startNotice);

  useEffect(() => {
    if (startNoticeRef.current) {
      setNotice(startNoticeRef.current);
    }
  }, [setNotice]);

  /** The latest graded state; the story always answers the fact this is on. */
  const latestRef = useRef<SessionResponse>(initial);
  const usedRef = useRef(new Map<FactId, number>());
  /** Whatever is driving the conversation now: the story, or an answer from the officer panel. */
  const runRef = useRef<AbortController | null>(null);

  const takeOver = useCallback((): AbortSignal => {
    runRef.current?.abort();
    const controller = new AbortController();
    runRef.current = controller;
    return controller.signal;
  }, []);

  const answer = useCallback(
    async (input: TurnInput, audioUrl: string | null, signal: AbortSignal): Promise<SessionResponse | null> => {
      if (audioUrl) {
        setAnswering(true);
        const played = await playShared(audioUrl, signal);
        setAnswering(false);
        if (!played) {
          setNotice("That sample audio did not play. Try an available sample or type the answer in the officer panel.");
          return null;
        }
      }
      if (signal.aborted) {
        return null;
      }
      const res = await post(input);
      if (res) {
        latestRef.current = res;
      }
      if (res && !signal.aborted) {
        await play(res.prompts);
      }
      return res;
    },
    [post, play, setNotice],
  );

  const continueStory = useCallback(
    async (signal: AbortSignal) => {
      if (!story) {
        return;
      }
      while (!signal.aborted) {
        const current = latestRef.current;
        const factId: FactId | undefined = current.view.facts[current.view.factIndex]?.factId;
        if (current.view.status !== "active" || !factId) {
          return;
        }
        await pause(PAUSE_BEFORE_ANSWER_MS, signal);
        if (signal.aborted) {
          return;
        }
        const phase = current.view.signing?.phase;
        const signingStep = story.flow === "signing" && (phase === "consent" || phase === "recheck");
        let clip: { id: string; audioUrl: string };
        const taken = usedRef.current.get(factId) ?? 0;
        if (signingStep) {
          clip = signingSample(lang, phase);
        } else {
          usedRef.current.set(factId, taken + 1);
          const step: StoryStep = story.script[factId]?.[taken] ?? "correct";
          clip = clipFor(factId, lang, step);
        }
        const next = await answer({ kind: "sample", id: clip.id }, clip.audioUrl, signal);
        if (!next || (signingStep && next.view.status === "active")) return;
      }
    },
    [answer, lang, story],
  );

  useEffect(() => {
    const signal = takeOver();
    const run = async () => {
      await play(initial.prompts);
      await continueStory(signal);
    };
    void run();
    return () => runRef.current?.abort();
  }, [initial, play, continueStory, takeOver]);

  // An answer from the panel stops whatever is playing, so her sample is not heard over Samjha's
  // line, and the story then carries on from the fact that answer leaves it on.
  const answerFromPanel = useCallback(
    async (input: TurnInput, audioUrl: string | null) => {
      // While the story's own answer is being checked, a panel answer would be refused as busy after
      // the story was already stopped, leaving nothing to speak the reply or go on.
      if (turns.busyRef.current) {
        return;
      }
      const signal = takeOver();
      skip(latestRef.current.prompts);
      if (await answer(input, audioUrl, signal)) {
        await continueStory(signal);
      }
    },
    [answer, continueStory, skip, takeOver, turns.busyRef],
  );

  const answerWithSample = useCallback(
    (sample: SampleAnswer) => {
      void answerFromPanel({ kind: "sample", id: sample.id }, sample.audioUrl);
    },
    [answerFromPanel],
  );
  const answerWithText = useCallback(
    (text: string) => {
      void answerFromPanel({ kind: "text", text }, null);
    },
    [answerFromPanel],
  );

  const done = turns.view.status !== "active" && !player.speaking;
  let turn: Turn = "her";
  if (done) {
    turn = "done";
  } else if (turns.busy) {
    turn = "thinking";
  } else if (answering) {
    turn = "listening";
  } else if (player.speaking) {
    turn = "samjha";
  }

  const noop = useCallback(() => undefined, []);
  return {
    view: turns.view,
    token: turns.token,
    turn,
    mode: "open",
    channel: "recorded",
    caption: player.caption,
    heard: turns.heard,
    readings: turns.readings,
    judge: turns.judge,
    lastVerdict: turns.lastVerdict,
    officerNote: turns.officerNote,
    notice: turns.notice,
    dropped: false,
    holdStart: noop,
    holdEnd: noop,
    reconnect: noop,
    answerWithSample,
    answerWithText,
  };
}
