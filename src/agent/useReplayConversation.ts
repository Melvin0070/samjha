"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { sampleId } from "@/core/samples";
import type { FactId, Lang } from "@/core/types";
import type { SampleAnswer, SessionResponse } from "@/lib/api-types";
import type { TurnInput } from "@/client/api";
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

function playClip(url: string, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve();
      return;
    }
    const audio = new Audio(url);
    const finish = () => {
      audio.pause();
      resolve();
    };
    audio.onended = finish;
    audio.onerror = finish;
    signal.addEventListener("abort", finish, { once: true });
    audio.play().catch(finish);
  });
}

function pause(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const id = window.setTimeout(resolve, ms);
    signal.addEventListener(
      "abort",
      () => {
        window.clearTimeout(id);
        resolve();
      },
      { once: true },
    );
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
  const { play } = player;
  const [answering, setAnswering] = useState(false);
  const lang = initial.view.lang;
  const startNoticeRef = useRef(startNotice);

  useEffect(() => {
    if (startNoticeRef.current) {
      setNotice(startNoticeRef.current);
    }
  }, [setNotice]);

  const answer = useCallback(
    async (input: TurnInput, audioUrl: string | null, signal: AbortSignal): Promise<SessionResponse | null> => {
      if (audioUrl) {
        setAnswering(true);
        await playClip(audioUrl, signal);
        setAnswering(false);
      }
      if (signal.aborted) {
        return null;
      }
      const res = await post(input);
      if (res && !signal.aborted) {
        await play(res.prompts);
      }
      return res;
    },
    [post, play],
  );

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const run = async () => {
      await play(initial.prompts);
      if (!story) {
        return;
      }
      const used = new Map<FactId, number>();
      let current: SessionResponse | null = initial;
      while (current && current.view.status === "active" && !signal.aborted) {
        const factId: FactId | undefined = current.view.facts[current.view.factIndex]?.factId;
        if (!factId) {
          break;
        }
        const taken = used.get(factId) ?? 0;
        used.set(factId, taken + 1);
        const step: StoryStep = story.script[factId]?.[taken] ?? "correct";
        const clip = clipFor(factId, lang, step);
        await pause(PAUSE_BEFORE_ANSWER_MS, signal);
        current = await answer({ kind: "sample", id: clip.id }, clip.audioUrl, signal);
      }
    };
    void run();
    return () => controller.abort();
  }, [initial, story, lang, play, answer]);

  const manual = useRef(new AbortController());
  useEffect(() => {
    const controller = manual.current;
    return () => controller.abort();
  }, []);

  const answerWithSample = useCallback(
    (sample: SampleAnswer) => {
      void answer({ kind: "sample", id: sample.id }, sample.audioUrl, manual.current.signal);
    },
    [answer],
  );
  const answerWithText = useCallback(
    (text: string) => {
      void answer({ kind: "text", text }, null, manual.current.signal);
    },
    [answer],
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
