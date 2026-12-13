import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { Answer } from "@/app/api/_lib/turn-engine";
import { SEED_LOAN } from "@/core/loan";
import { createSession } from "@/core/session";
import { MULAW_SILENCE } from "./audio";
import { createCall } from "./call-flow";
import { CallSocket, parseFrame, readClip } from "./socket";

const FRAME_BYTES = 160;
const SILENCE_FRAMES = 50;

function media(bytes: Uint8Array): string {
  return JSON.stringify({ event: "media", media: { payload: Buffer.from(bytes).toString("base64") } });
}

function harness() {
  const sent: Record<string, unknown>[] = [];
  const answers: Answer[] = [];
  const timers: (() => void)[] = [];
  let closed = false;
  const call = new CallSocket(
    createCall(createSession(SEED_LOAN, "hi", "s-test", "2026-12-13T00:00:00Z")),
    { send: (t) => sent.push(JSON.parse(t) as Record<string, unknown>), close: () => (closed = true) },
    {
      clip: readClip,
      tts: null,
      setTimer: (fn) => timers.push(fn),
      grade: async (_s, answer) => {
        answers.push(answer);
        return { ok: false, error: "key not set", status: 503 };
      },
    },
  );
  return { call, sent, answers, timers, isClosed: () => closed };
}

const events = (sent: Record<string, unknown>[]) => sent.map((m) => m.event);

function feed(call: CallSocket, audio: Uint8Array): void {
  for (let i = 0; i < audio.length; i += FRAME_BYTES) {
    call.onMessage(media(audio.subarray(i, i + FRAME_BYTES)));
  }
}

describe("phone socket (R-TEL-1)", () => {
  it("R-TEL-1: parses Plivo's frames and ignores what it does not know", () => {
    expect(parseFrame('{"event":"start","start":{"streamId":"st","callId":"c"}}')).toEqual({
      event: "start",
      streamId: "st",
      callId: "c",
    });
    expect(parseFrame('{"event":"dtmf","dtmf":{"digit":"1"}}')).toEqual({ event: "dtmf", digit: "1" });
    expect(parseFrame('{"event":"playedStream","name":"line-1"}')).toEqual({ event: "playedStream", name: "line-1" });
    expect(parseFrame(media(new Uint8Array([1, 2])))).toEqual({ event: "media", payload: new Uint8Array([1, 2]) });
    expect(parseFrame("not json")).toBeNull();
    expect(parseFrame('{"event":"other"}')).toBeNull();
  });

  it("R-TEL-1: start plays the opening clips then a checkpoint; her answer goes to the judge on the phone channel", async () => {
    const h = harness();
    h.call.onMessage('{"event":"start","start":{"streamId":"st","callId":"c"}}');
    await h.call.idle();
    expect(events(h.sent)).toContain("playAudio");
    const last = h.sent.at(-1);
    expect(last).toMatchObject({ event: "checkpoint", streamId: "st" });

    h.call.onMessage(JSON.stringify({ event: "playedStream", name: last?.name }));
    await h.call.idle();
    expect(h.call.state.phase).toBe("listening");

    const answer = readFileSync(join(process.cwd(), "evals", "fixtures", "tel", "total.hi.correct.ulaw"));
    feed(h.call, new Uint8Array(FRAME_BYTES * SILENCE_FRAMES).fill(MULAW_SILENCE));
    feed(h.call, new Uint8Array(answer));
    feed(h.call, new Uint8Array(FRAME_BYTES * SILENCE_FRAMES).fill(MULAW_SILENCE));
    await h.call.idle();
    await new Promise((r) => setTimeout(r, 0));

    expect(h.answers).toHaveLength(1);
    expect(h.answers[0]).toMatchObject({ kind: "audio", channel: "phone" });
    const audio = h.answers[0]?.kind === "audio" ? h.answers[0].audio : null;
    expect(audio?.type).toBe("audio/wav");
    expect(audio?.size).toBeGreaterThan(answer.length);
  });

  it("R-TEL-1: a key repeats; stop ends the call and nothing more is sent", async () => {
    const h = harness();
    h.call.onMessage('{"event":"start","start":{"streamId":"st","callId":"c"}}');
    await h.call.idle();
    const name = h.sent.at(-1)?.name;
    h.call.onMessage(JSON.stringify({ event: "playedStream", name }));
    const before = h.sent.length;
    h.call.onMessage('{"event":"dtmf","dtmf":{"digit":"1"}}');
    await h.call.idle();
    expect(h.sent.length).toBeGreaterThan(before);

    h.call.onMessage('{"event":"stop"}');
    await h.call.idle();
    const after = h.sent.length;
    h.call.onMessage('{"event":"dtmf","dtmf":{"digit":"1"}}');
    await h.call.idle();
    expect(h.sent.length).toBe(after);
  });

  it("R-TEL-8: a line id that could leave the clip folder is never read", async () => {
    expect(await readClip("hi", "../../package")).toBeNull();
    expect(await readClip("..", "greeting")).toBeNull();
    expect(await readClip("hi", "greeting")).not.toBeNull();
  });
});
