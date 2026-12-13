import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { POST as start } from "@/app/api/session/route";
import { GET as samples } from "@/app/api/samples/route";
import { POST as turn } from "@/app/api/turn/route";
import type { SampleAnswer, SessionResponse, TurnResponse } from "@/lib/api-types";
import { shownFact } from "@/components/signing-view";
import { pcmOfWav } from "@/telephony/audio";
import { OPEN_ANSWER_VAD } from "./answer-mic";
import { INTERRUPT_MS, MicTurns, SILENCE_MS } from "./mic-turns";
import type { MicEvent } from "./mic-turns";

const RATE = 48_000;
const BLOCK_MS = 100;
const BLOCK = (RATE * BLOCK_MS) / 1000;
const LOUD = 0.3;
const MS = 1000;

/** The packaged refusal recording, at the browser's rate, as the microphone would hand it over. */
function refusal(): Float32Array {
  const pcm = pcmOfWav(new Uint8Array(readFileSync("public/audio/signing/consent.hi.refused.wav")));
  if (!pcm) throw new Error("unreadable wav");
  const out = new Float32Array(Math.round((pcm.pcm.length * RATE) / pcm.rate));
  for (let i = 0; i < out.length; i++) {
    out[i] = (pcm.pcm[Math.floor((i * pcm.rate) / RATE)] ?? 0) / 32_768;
  }
  return out;
}

function run(mic: MicTurns, audio: Float32Array, fromMs: number, speaking = false): { events: MicEvent[]; endMs: number } {
  const events: MicEvent[] = [];
  let endMs = fromMs;
  for (let at = 0; at + BLOCK <= audio.length; at += BLOCK) {
    endMs += BLOCK_MS;
    events.push(...mic.feed(audio.subarray(at, at + BLOCK), RATE, endMs, speaking));
  }
  return { events, endMs };
}

const quiet = (ms: number) => new Float32Array((RATE * ms) / MS);

describe("signing check on a live microphone", () => {
  it("R-VOICE-13: her recorded refusal opens one turn and closes it as one answer clip", () => {
    const mic = new MicTurns();
    mic.listen(0);
    const voice = refusal();
    const audio = new Float32Array(voice.length + quiet(2000).length * 2);
    audio.set(voice, quiet(2000).length);
    const { events } = run(mic, audio, 0);
    expect(events.map((e) => e.type)).toEqual(["start", "answer"]);
    const answer = events[1];
    if (answer?.type !== "answer") throw new Error("no answer");
    expect(answer.overSamjha).toBe(false);
    expect(answer.endMs - answer.startMs).toBeGreaterThan((voice.length / RATE) * MS * 0.5);
  });

  it("R-VOICE-13: an unanswered question is asked again once, and only after the silence", () => {
    const mic = new MicTurns();
    mic.listen(0);
    const early = run(mic, quiet(SILENCE_MS - 1000), 0);
    expect(early.events).toEqual([]);
    const late = run(mic, quiet(2000), early.endMs);
    expect(late.events).toEqual([{ type: "silence" }]);
    expect(run(mic, quiet(SILENCE_MS + 1000), late.endMs).events).toEqual([]);
  });

  it("R-VOICE-13: she can cut into a line, and quiet echo of the line does not count as her", () => {
    const mic = new MicTurns();
    const echo = new Float32Array(RATE).fill(0.02);
    expect(run(mic, echo, 0, true).events).toEqual([]);
    const loud = new Float32Array(RATE / 2).fill(LOUD);
    const { events } = run(mic, loud, 1000, true);
    expect(events).toEqual([{ type: "start", overSamjha: true }]);
  });

  it("R-VOICE-13: a short loud burst over a line, as loudspeaker echo, neither stops the line nor is graded", () => {
    const mic = new MicTurns();
    const burst = new Float32Array((RATE * (INTERRUPT_MS / 2)) / MS).fill(LOUD);
    const audio = new Float32Array(burst.length + quiet(1000).length);
    audio.set(burst);
    expect(run(mic, audio, 0, true).events).toEqual([]);
  });

  it("R-VOICE-13: a paused microphone, as in hold-to-talk, takes no turns and asks nothing again", () => {
    const mic = new MicTurns();
    mic.listen(0);
    mic.paused = true;
    const loud = new Float32Array(RATE).fill(LOUD);
    expect(run(mic, loud, 0).events).toEqual([]);
    expect(run(mic, quiet(SILENCE_MS * 2), 1000).events).toEqual([]);
  });

  it("R-NEED-10: a pause to think inside an application answer does not end it, and a longer quiet does", () => {
    const mic = new MicTurns(OPEN_ANSWER_VAD);
    mic.listen(0);
    const room = run(mic, quiet(1000), 0);
    const first = run(mic, new Float32Array(RATE).fill(LOUD), room.endMs);
    const thinking = run(mic, quiet(800), first.endMs);
    const second = run(mic, new Float32Array(RATE).fill(LOUD), thinking.endMs);
    const after = run(mic, quiet(2000), second.endMs);
    const types = [first, thinking, second, after].map((part) => part.events.map((e) => e.type));
    expect(types).toEqual([["start"], [], [], ["answer"]]);
  });

  it("R-VOICE-14: at the insurance question the picture, bead and sample answer are the insurance choice", async () => {
    const opened = await start(new Request("http://localhost/api/session", { method: "POST", body: JSON.stringify({ lang: "hi", flow: "signing" }) }));
    let current = (await opened.json()) as SessionResponse;
    for (const text of ["38600", "870 मंगलवार", "52 हफ्ते", "45240", "मर गई तो लोन माफ हो जाएगा", "50 रुपये"]) {
      const form = new FormData();
      form.set("token", current.token);
      form.set("text", text);
      current = (await (await turn(new Request("http://localhost/api/turn", { method: "POST", body: form }))).json()) as TurnResponse;
    }
    expect(current.view.signing?.phase).toBe("consent");
    const shown = shownFact(current.view);
    expect(shown.factId).toBe("insurance");
    expect(current.view.facts[shown.index]?.factId).toBe("insurance");
    const res = await samples(new Request("http://localhost/api/samples?fact=insurance&lang=hi&phase=consent"));
    const tray = (await res.json()) as SampleAnswer[];
    expect(tray.map((s) => s.id)).toEqual(["consent.hi.refused"]);
  });
});
