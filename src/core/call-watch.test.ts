import { describe, expect, it } from "vitest";
import { CallWatch, type CallEvent, type TurnLines } from "./call-watch";
import { linesFromInstructions, linesToInstructions } from "./voice-rules";

const EXPLAIN = { text: "हर मंगलवार आठ सौ सत्तर रुपये भरने हैं।", freedom: "verbatim" as const };
const ASK = { text: "अपने शब्दों में बताइए, हर हफ्ते कितना भरना है?", freedom: "verbatim" as const };
const DELTA = "response.output_audio_transcript.delta";
const DONE = "response.output_audio_transcript.done";
const SIGNED = "signed:";

/** Stands in for the signature check: only instructions carrying the mark are the server's. */
function read(instructions: string): TurnLines | null {
  if (!instructions.startsWith(SIGNED)) {
    return null;
  }
  const [, seq, ...rest] = instructions.split(":");
  return { seq: Number(seq), lines: linesFromInstructions(rest.join(":")) };
}

function handOver(seq: number, lines: { text: string; freedom: "verbatim" | "rephrase" }[]): CallEvent {
  return { type: "session.updated", session: { instructions: `${SIGNED}${seq}:${linesToInstructions(lines, "hi")}` } };
}

/** Feeds events and returns every reason the watch gave to stop the speech. */
function run(watch: CallWatch, events: CallEvent[]): string[] {
  const stops: string[] = [];
  for (const event of events) {
    const reason = watch.onEvent(event);
    if (reason !== null) {
      stops.push(reason);
    }
  }
  return stops;
}

function speech(deltas: string[], status = "completed"): CallEvent[] {
  return [
    { type: "response.created" },
    ...deltas.map((delta) => ({ type: DELTA, delta })),
    { type: DONE, transcript: deltas.join("") },
    { type: "response.done", response: { status } },
  ];
}

describe("linesFromInstructions", () => {
  it("R-GUARD-8: reads back exactly the lines that were written, in order", () => {
    const lines = [EXPLAIN, { text: "मंगल के दिन  आठ सौ सत्तर\nदेने होंगे", freedom: "rephrase" as const }, ASK];
    expect(linesFromInstructions(linesToInstructions(lines, "bho"))).toEqual([
      EXPLAIN,
      { text: "मंगल के दिन आठ सौ सत्तर देने होंगे", freedom: "rephrase" },
      ASK,
    ]);
    expect(linesFromInstructions(linesToInstructions([], "hi"))).toEqual([]);
  });
});

describe("CallWatch", () => {
  it("R-GUARD-8: the turn's lines spoken as written are left alone", () => {
    const watch = new CallWatch(read, { seq: 1, lines: [EXPLAIN, ASK] });
    expect(run(watch, speech(["हर मंगलवार आठ सौ ", "सत्तर रुपये भरने हैं। ", ASK.text]))).toEqual([]);
  });

  it("R-GUARD-8: a figure the server did not give stops the speech mid-sentence, once", () => {
    const watch = new CallWatch(read, { seq: 1, lines: [EXPLAIN, ASK] });
    const stops = run(watch, speech(["हर मंगलवार आठ सौ ", "सत्रह रुपये भर", "ने हैं।"]));
    expect(stops).toHaveLength(1);
    expect(stops[0]).toContain("817");
  });

  it("R-GUARD-8: speech the browser asked for with its own instructions is judged against the server's lines", () => {
    const watch = new CallWatch(read, { seq: 1, lines: [ASK] });
    const stops = run(watch, speech(["आज बाज़ार में बहुत भीड़ है, ", "पूरे पचास हज़ार रुपये मिलेंगे।"]));
    expect(stops[0]).toContain("50000");
  });

  it("R-GUARD-8: unsigned instructions lock the watch until the server's lines arrive", () => {
    const watch = new CallWatch(read, { seq: 1, lines: [ASK] });
    watch.onEvent({ type: "session.updated", session: { instructions: linesToInstructions([EXPLAIN], "hi") } });
    expect(run(watch, speech(["हर मंगलवार "]))).toEqual(["spoke when the server had given it no lines"]);
    watch.onEvent(handOver(2, [EXPLAIN]));
    expect(run(watch, speech([EXPLAIN.text]))).toEqual([]);
  });

  it("R-GUARD-8: an older hand-over replayed does not replace the newer lines", () => {
    const watch = new CallWatch(read, { seq: 5, lines: [ASK] });
    watch.onEvent(handOver(3, [EXPLAIN]));
    expect(run(watch, speech([EXPLAIN.text]))[0]).toContain("870");
    watch.onEvent(handOver(6, [EXPLAIN]));
    expect(run(watch, speech([EXPLAIN.text]))).toEqual([]);
  });

  it("R-GUARD-8: with no lines at all, any speech is stopped", () => {
    const watch = new CallWatch(read, null);
    expect(run(watch, speech(["नमस्ते "]))).toHaveLength(1);
    const empty = new CallWatch(read, { seq: 1, lines: [] });
    expect(run(empty, speech(["नमस्ते "]))).toHaveLength(1);
  });

  it("R-GUARD-8: a figure left out is caught when the speech completes", () => {
    const watch = new CallWatch(read, { seq: 1, lines: [EXPLAIN] });
    expect(run(watch, speech(["हर मंगलवार रुपये भरने हैं। "]))[0]).toContain("left out");
  });

  it("R-GUARD-8: speech she cut short is not judged for what it left out", () => {
    const watch = new CallWatch(read, { seq: 1, lines: [EXPLAIN, ASK] });
    expect(run(watch, speech(["हर मंगलवार "], "cancelled"))).toEqual([]);
  });

  it("R-GUARD-8: the closing question said again on its own stands", () => {
    const watch = new CallWatch(read, { seq: 1, lines: [EXPLAIN, ASK] });
    expect(run(watch, speech([ASK.text]))).toEqual([]);
  });

  it("R-GUARD-8: each response is judged on its own transcript", () => {
    const watch = new CallWatch(read, { seq: 1, lines: [EXPLAIN] });
    expect(run(watch, [...speech([EXPLAIN.text]), ...speech([EXPLAIN.text])])).toEqual([]);
  });
});

describe("CallWatch replay after a lock", () => {
  it("R-GUARD-8: an unsigned update does not let an older hand-over back in", () => {
    const watch = new CallWatch(read, { seq: 5, lines: [ASK] });
    watch.onEvent({ type: "session.updated", session: { instructions: "unsigned" } });
    watch.onEvent(handOver(2, [EXPLAIN]));
    expect(run(watch, speech([EXPLAIN.text]))).toHaveLength(1);
    watch.onEvent(handOver(6, [EXPLAIN]));
    expect(run(watch, speech([EXPLAIN.text]))).toEqual([]);
  });
});
