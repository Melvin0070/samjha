import { describe, expect, it } from "vitest";
import type { NeedHeard, NeedQuestions } from "@/app/api/need/route";
import { NEED_QUESTIONS } from "@/core/need";
import type { Prompt } from "@/lib/api-types";
import { runNeed } from "./need-run";
import type { NeedRunDeps, NeedRunStart, NeedTurn } from "./need-run";

const prompt = (text: string): Prompt => ({ text }) as Prompt;
const ASKED: NeedQuestions = {
  questions: NEED_QUESTIONS.map((question) => ({ question, prompt: prompt(question), textEn: question })),
  amountAgain: prompt("amountAgain"),
};
const SAID: NeedTurn = { clip: new Blob(["x"]) };
const SILENT: NeedTurn = { clip: null };
const OK: NeedHeard = { heard: "सिलाई मशीन", amount: 30_000, again: false };
const UNCLEAR: NeedHeard = { heard: "ढाई", amount: null, again: true };
const NOTHING: NeedHeard = { heard: "", amount: null, again: true };

interface Script {
  turns?: NeedTurn[];
  results?: NeedHeard[];
  mic?: boolean;
  start?: Partial<NeedRunStart>;
  deps?: Partial<NeedRunDeps>;
  controller?: AbortController;
}

async function run({ turns = [], results = [], mic = true, start = {}, deps = {}, controller = new AbortController() }: Script) {
  const log: string[] = [];
  await runNeed(
    ASKED,
    { index: 0, byHand: false, ...start },
    {
      play: async (line) => void log.push(`ask ${line.text}`),
      openMic: async () => mic,
      closeMic: () => void log.push("close"),
      listen: async () => {
        log.push("listen");
        return turns.shift() ?? SAID;
      },
      send: async () => results.shift() ?? OK,
      pause: async () => undefined,
      onStage: () => undefined,
      onHeard: (question) => void log.push(`keep ${question}`),
      onWait: (reason) => void log.push(`wait ${reason}`),
      onDone: () => void log.push("done"),
      ...deps,
    },
    controller.signal,
  );
  return log;
}

describe("her application questions, without a button", () => {
  it("R-NEED-10: all four are asked, heard and kept in order, then the microphone is closed", async () => {
    expect(await run({})).toEqual([
      ...NEED_QUESTIONS.flatMap((q) => [`ask ${q}`, "listen", `keep ${q}`]),
      "close",
      "done",
    ]);
  });

  it("R-NEED-10: a silence is asked again once, then the question waits for a tap with the microphone closed", async () => {
    expect(await run({ turns: [SILENT, SILENT] })).toEqual(["ask purpose", "listen", "ask purpose", "listen", "close", "wait silence"]);
  });

  it("R-NEED-10: a clip in which nothing was heard counts as a silence and keeps nothing", async () => {
    expect(await run({ results: [NOTHING, NOTHING] })).toEqual(["ask purpose", "listen", "ask purpose", "listen", "close", "wait silence"]);
  });

  it("R-NEED-10: an unclear amount is asked again with its own line, and a clear one moves on", async () => {
    const log = await run({ start: { index: 1 }, results: [UNCLEAR, OK] });
    expect(log.slice(0, 7)).toEqual(["ask amount", "listen", "keep amount", "ask amountAgain", "listen", "keep amount", "ask user"]);
  });

  it("R-NEED-10: by hand, each question waits for the tap, and one tapped answer leads to the next question", async () => {
    expect(await run({ start: { byHand: true } })).toEqual(["ask purpose", "close", "wait by_hand"]);
    expect(await run({ start: { byHand: true, tapped: true } })).toEqual([
      "listen", "keep purpose", "ask amount", "close", "wait by_hand",
    ]);
  });

  it("R-NEED-10: with no microphone the question is still asked, and can be typed", async () => {
    expect(await run({ mic: false })).toEqual(["ask purpose", "close", "wait no_mic"]);
  });

  it("R-NEED-10: stopping while an answer is being heard keeps nothing and asks nothing more", async () => {
    const controller = new AbortController();
    const send = async () => {
      controller.abort();
      return OK;
    };
    expect(await run({ controller, deps: { send } })).toEqual(["ask purpose", "listen"]);
  });
});
