// Turn latency on the phone channel: from the last sound she makes to the first sound
// Samjha sends back, in real time. After NarayanaSabari's scripts/tel-latency.mjs in pull request 45.
//
//   npm run tel:latency -- [hi|bho|mai] [--live]
//
// Keyless (default): her answer is graded as the sample it is, so the figure is our own
// path: hearing that she has stopped, the judge, and putting the line together.
// --live grades the clip's audio with the real recognisers. It needs keys and costs money.

import { memoryStore } from "@/app/api/_lib/store";
import type { Answer } from "@/app/api/_lib/turn-engine";
import { sampleId } from "@/core/samples";
import { FACT_ORDER, LANGS, type Lang } from "@/core/types";
import { FRAME_MS, FRAME_SAMPLES, MULAW_SILENCE, mulawDecode, TEL_RATE } from "@/telephony/audio";
import { Call, type AnswerWindow } from "@/telephony/call";
import { answerClip, lineClip } from "@/telephony/clips";

/** A decoded sample louder than this can be heard. */
const AUDIBLE = 200;
const LEAD_IN_FRAMES = 25;
const GIVE_UP_MS = 30_000;
const MS_PER_SEC = 1000;
const SILENCE = new Uint8Array(FRAME_SAMPLES).fill(MULAW_SILENCE);

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, Math.max(0, ms)));

function firstAudible(mulaw: Uint8Array): number {
  return mulawDecode(mulaw).findIndex((sample) => Math.abs(sample) > AUDIBLE);
}

function lastAudibleFrame(mulaw: Uint8Array): number {
  return Math.floor(mulawDecode(mulaw).findLastIndex((sample) => Math.abs(sample) > AUDIBLE) / FRAME_SAMPLES);
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const lang: Lang = LANGS.find((known) => args.includes(known)) ?? "hi";
  const live = args.includes("--live");
  let spoken = "";
  let lastSoundAt: number | null = null;
  let replyAt: number | null = null;
  let listening = false;
  let over = false;

  const call = new Call({
    callId: "latency",
    lang,
    store: memoryStore(),
    clip: lineClip,
    line: {
      play(audio, mark) {
        if (lastSoundAt !== null && replyAt === null) {
          const at = firstAudible(audio);
          replyAt = performance.now() + (Math.max(at, 0) * MS_PER_SEC) / TEL_RATE;
        }
        // A carrier reports the mark once the line has played; here at once, so only our own time is measured.
        setImmediate(() => {
          call.played(mark);
          listening = true;
        });
      },
      clear: () => undefined,
      hangup: () => {
        over = true;
      },
    },
    answerOf: live
      ? undefined
      : (window: AnswerWindow): Answer => (window.audio.size === 0 ? { kind: "audio", audio: new Blob([]), channel: "phone" } : { kind: "sample", id: spoken }),
    now: () => new Date().toISOString(),
    newId: () => crypto.randomUUID(),
  });
  await call.start();

  const times: number[] = [];
  for (const factId of FACT_ORDER) {
    while (!listening && !over) {
      await sleep(FRAME_MS);
    }
    if (over) {
      break;
    }
    spoken = sampleId(factId, lang, "correct");
    const clip = answerClip(spoken);
    if (!clip) {
      throw new Error(`no clip for ${spoken}`);
    }
    const lastFrame = LEAD_IN_FRAMES + lastAudibleFrame(clip);
    listening = false;
    lastSoundAt = null;
    replyAt = null;
    const start = performance.now();
    // Paced against the clock, not by adding sleeps, so the frames do not drift.
    for (let frame = 0; replyAt === null && performance.now() - start < GIVE_UP_MS; frame += 1) {
      await sleep(start + frame * FRAME_MS - performance.now());
      const from = (frame - LEAD_IN_FRAMES) * FRAME_SAMPLES;
      call.media(from >= 0 && from < clip.length ? clip.subarray(from, from + FRAME_SAMPLES) : SILENCE);
      if (frame === lastFrame) {
        lastSoundAt = performance.now();
      }
    }
    if (replyAt === null || lastSoundAt === null) {
      process.stdout.write(`${spoken}\tno reply\n`);
      process.exitCode = 1;
      break;
    }
    const ms = Math.round(replyAt - lastSoundAt);
    times.push(ms);
    process.stdout.write(`${spoken}\t${ms} ms\n`);
  }
  call.closed();
  await call.idle();
  if (times.length > 0) {
    const sorted = [...times].sort((a, b) => a - b);
    process.stdout.write(`turns ${times.length}  median ${sorted[Math.floor(sorted.length / 2)]} ms  max ${sorted.at(-1)} ms  (${live ? "live" : "keyless"})\n`);
  }
}

main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
