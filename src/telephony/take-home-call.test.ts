import { afterEach, describe, expect, it, vi } from "vitest";
import { SEED_LOAN } from "@/core/loan";
import { askRecord } from "@/core/script";
import type { Lang } from "@/core/types";
import { FRAME_SAMPLES, mulawEncode, MULAW_SILENCE } from "./audio";
import { lineClip } from "./clips";
import { NOTICE_LINE } from "./notice";
import { TakeHomeCall } from "./take-home-call";

// The wording and rules live in src/core/take-home.ts and are tested there. Here only the call's flow is.
vi.mock("@/core/take-home", () => ({
  takeHomeText: (line: string) => `<${line}>`,
  checkIdentity: (readings: readonly string[]) => {
    if (readings.length && readings.every((text) => text === "meena")) return "match";
    if (readings.length && readings.every((text) => text === "stranger")) return "mismatch";
    return "unclear";
  },
  wantsPerson: (text: string) => text === "person",
  isDone: (text: string) => text === "bye",
  PROACTIVE_TOPICS: [],
}));

const MARKER = Uint8Array.of(1, 2, 3);
const WAVE = mulawEncode(Int16Array.from({ length: FRAME_SAMPLES }, (__, i) => i % 2 ? -6000 : 6000));
const SILENCE = new Uint8Array(FRAME_SAMPLES).fill(MULAW_SILENCE);
const SILENT_FRAMES = 400;

function fixture(readings: readonly (readonly string[])[] = []) {
  const line = { play: vi.fn(), clear: vi.fn(), hangup: vi.fn() };
  const speak = vi.fn<(text: string, lang: Lang) => Promise<Uint8Array | null>>(async () => MARKER);
  const queue = [...readings];
  const hear = vi.fn<(clip: Blob, lang: Lang) => Promise<readonly string[]>>(async () => queue.shift() ?? []);
  const bookCallback = vi.fn<() => Promise<void>>(async () => undefined);
  const call = new TakeHomeCall({ lang: "hi", line, loan: SEED_LOAN, speak, hear, bookCallback });
  const ack = () => call.played(line.play.mock.lastCall?.[1]);
  const said = () => speak.mock.calls.map(([text]) => text);
  async function start(): Promise<void> {
    await call.start();
    ack();
    await call.idle();
  }
  async function answer(): Promise<void> {
    ack();
    for (let i = 0; i < 15; i++) call.media(SILENCE);
    for (let i = 0; i < 15; i++) call.media(WAVE);
    for (let i = 0; i < 25; i++) call.media(SILENCE);
    await call.idle();
  }
  async function silence(): Promise<void> {
    ack();
    for (let i = 0; i < SILENT_FRAMES; i++) call.media(SILENCE);
    await call.idle();
  }
  return { call, line, speak, bookCallback, ack, said, start, answer, silence };
}

afterEach(() => vi.useRealTimers());

describe("the take-home number", () => {
  it("R-CALL-12, R-CALL-14: speaks first, checks identity, reads back her loan and answers from the record", async () => {
    const f = fixture([["meena", "meena"], ["किस्त कितनी है", "किस्त कितनी है"], ["bye", "bye"]]);
    await f.start();
    expect(f.line.play.mock.calls[0][0]).toEqual(lineClip("hi", NOTICE_LINE));
    expect(f.said()).toEqual(["<intro> <id_question>"]);
    await f.answer();
    expect(f.said().at(-1)).toBe("<readback> <offer>");
    await f.answer();
    const reply = f.said().at(-1) ?? "";
    expect(reply).toBe(`${askRecord("किस्त कितनी है", SEED_LOAN, "hi").text} <prompt_more>`);
    await f.answer();
    expect(f.said().at(-1)).toBe("<goodbye>");
    f.ack();
    expect(f.line.hangup).toHaveBeenCalledOnce();
    expect(f.bookCallback).not.toHaveBeenCalled();
  });

  it("R-CALL-14: two readings that disagree on the question are not answered", async () => {
    const f = fixture([["meena", "meena"], ["किस्त कितनी है", "कुल कितना देना है"]]);
    await f.start();
    await f.answer();
    await f.answer();
    expect(f.said().at(-1)).toBe("<not_heard> <prompt_more>");
  });

  it("R-CALL-14: an answer the guard refuses is replaced by her readback, and the call goes on", async () => {
    const f = fixture([["meena", "meena"], ["कुल कितना देना है", "कुल कितना देना है"]]);
    await f.start();
    await f.answer();
    await f.answer();
    expect(f.said().at(-1)).toBe("<readback> <prompt_more>");
    expect(f.line.hangup).not.toHaveBeenCalled();
  });

  it("R-CALL-11: a wrong identity answer says nothing of her loan, books a callback and hangs up", async () => {
    const f = fixture([["stranger", "stranger"]]);
    await f.start();
    await f.answer();
    expect(f.said()).toEqual(["<intro> <id_question>", "<id_failed>"]);
    expect(f.bookCallback).toHaveBeenCalledOnce();
    f.ack();
    expect(f.line.hangup).toHaveBeenCalledOnce();
  });

  it("R-CALL-11: an unclear identity answer is asked again twice, then fails", async () => {
    const f = fixture([["x", "y"], ["x", "y"], ["x", "y"]]);
    await f.start();
    await f.answer();
    await f.answer();
    await f.answer();
    expect(f.said()).toEqual(["<intro> <id_question>", "<not_heard> <id_question>", "<not_heard> <id_question>", "<id_failed>"]);
    expect(f.bookCallback).toHaveBeenCalledOnce();
  });

  it("R-CALL-10: asking for a person books a callback and ends", async () => {
    const f = fixture([["meena", "meena"], ["person", "something"]]);
    await f.start();
    await f.answer();
    await f.answer();
    expect(f.bookCallback).toHaveBeenCalledOnce();
    expect(f.said().at(-1)).toBe("<person>");
    f.ack();
    expect(f.line.hangup).toHaveBeenCalledOnce();
  });

  it("R-CALL-10: key 0 books a callback at any point", async () => {
    const f = fixture();
    await f.start();
    f.call.key("0");
    await f.call.idle();
    expect(f.bookCallback).toHaveBeenCalledOnce();
    expect(f.said().at(-1)).toBe("<person>");
  });

  it("R-CALL-14: three silences in a row end the call with a goodbye", async () => {
    const f = fixture([["meena", "meena"]]);
    await f.start();
    await f.answer();
    await f.silence();
    await f.silence();
    await f.silence();
    expect(f.said().slice(-3)).toEqual(["<prompt_more>", "<prompt_more>", "<goodbye>"]);
    f.ack();
    expect(f.line.hangup).toHaveBeenCalledOnce();
  });
});
