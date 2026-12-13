import { sampleId } from "@/core/samples";
import { lineText } from "@/core/script";
import { FACT_ORDER, type Verdict } from "@/core/types";
import { MULAW_SILENCE, TEL_RATE } from "./audio";
import type { CallOutcome } from "./call";
import { NOTICE_LINE, NOTICE_TEXT } from "./notice";
import { simulateCall } from "./sim";

const LANG = "hi";
const MS_PER_SECOND = 1000;

type Turn = { at: number; text: string } & (
  | { speaker: "samjha" }
  | { speaker: "borrower"; fact: string | null; verdict: Verdict }
);

export interface DemoCall {
  mulaw: string;
  turns: Turn[];
  outcome: CallOutcome;
}

export async function demoCall(): Promise<DemoCall> {
  const clips: { at: number; audio: Uint8Array }[] = [];
  const call = await simulateCall({
    lang: LANG,
    moves: FACT_ORDER.map((fact) => ({ do: "answer", sample: sampleId(fact, LANG, "correct") })),
    onClip: (ms, audio) => clips.push({ at: ms / MS_PER_SECOND, audio }),
  });

  // A stale clip or a fallback must never pair the wrong words with a verdict.
  const events = call.log.filter((entry) => entry.type === "said" || entry.type === "heard");
  if (!call.hungUp || call.record?.endReason !== "finished" || events.length !== clips.length ||
      call.played.some((part) => part.cleared)) throw new Error("Incomplete simulated phone call");

  const turns: Turn[] = [];
  const parts: Uint8Array[] = [];
  let end = 0;
  for (const [index, event] of events.entries()) {
    const clip = clips[index];
    // The detector can turn over to Samjha during a sample's trailing silence.
    // Keep the entire recording in the replay without talking over either side.
    const start = Math.max(end, Math.round(clip.at * TEL_RATE));
    const at = start / TEL_RATE;
    const audio = clip.audio;
    parts.push(Buffer.alloc(start - end, MULAW_SILENCE), audio);
    end = start + audio.length;
    if (event.type === "heard") {
      turns.push({ at, speaker: "borrower", text: event.heard, verdict: event.verdict, fact: event.factId });
    } else {
      if (event.fallback) throw new Error("Missing simulated phone clip");
      const text = event.lines.map((id) => id === NOTICE_LINE ? NOTICE_TEXT[LANG] : lineText(LANG, id)).join(" ");
      turns.push({ at, speaker: "samjha", text });
    }
  }
  return { mulaw: Buffer.concat(parts).toString("base64"), turns, outcome: call.record.outcome };
}
