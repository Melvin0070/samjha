#!/usr/bin/env node
// Turn latency on the phone channel: from the last sample she sends to the first
// audible sample Samjha sends back. A port of sktm's scripts/latency_test.py.
// Each committed answer clip is played into the real socket handler in real time,
// 20 ms a frame, behind a quiet lead-in; Plivo's checkpoints are answered at once.
//
//   node scripts/tel-latency.mjs [--lang hi] [--kind correct] [--count 6] [--live]
//
// Keyless (default): her answer is graded as the sample it is, so no speech service
// is called; the figure is our own path (speech detection, grading, speaking).
// --live grades the clip's audio with the real recognisers. It needs keys and costs money.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { tsImport } from "tsx/esm/api";

const FRAME_BYTES = 160;
const FRAME_MS = 20;
const RATE = 8000;
const MULAW_SILENCE = 0xff;
/** Decoded magnitude above this is audible, as sktm's |pcm| > 200. */
const AUDIBLE = 200;
const LEAD_IN_FRAMES = 25;
const TAIL_FRAMES = 150;
const MS_PER_S = 1000;

const { values } = parseArgs({
  options: {
    lang: { type: "string", default: "hi" },
    kind: { type: "string", default: "correct" },
    count: { type: "string", default: "6" },
    live: { type: "boolean", default: false },
  },
});

const load = (path) => tsImport(path, import.meta.url);
const [{ CallSocket, readClip }, { createCall }, { createSession }, { SEED_LOAN }, types, audio, engine, samples] =
  await Promise.all([
    load("../src/telephony/socket.ts"),
    load("../src/telephony/call-flow.ts"),
    load("../src/core/session.ts"),
    load("../src/core/loan.ts"),
    load("../src/core/types.ts"),
    load("../src/telephony/audio.ts"),
    load("../src/app/api/_lib/turn-engine.ts"),
    load("../src/core/samples.ts"),
  ]);

const sleep = (ms) => new Promise((r) => setTimeout(r, Math.max(0, ms)));

function firstAudible(ulaw) {
  const pcm = audio.mulawDecode(ulaw);
  for (let i = 0; i < pcm.length; i += 1) {
    if (Math.abs(pcm[i]) > AUDIBLE) return i;
  }
  return -1;
}

function lastAudibleFrame(ulaw) {
  const pcm = audio.mulawDecode(ulaw);
  for (let i = pcm.length - 1; i >= 0; i -= 1) {
    if (Math.abs(pcm[i]) > AUDIBLE) return Math.floor(i / FRAME_BYTES);
  }
  return -1;
}

function media(bytes) {
  return JSON.stringify({ event: "media", media: { payload: Buffer.from(bytes).toString("base64") } });
}

async function measure() {
  const lang = values.lang;
  const opening = createSession(SEED_LOAN, lang, "latency", new Date().toISOString());
  let lastCallerAt = null;
  let firstOutAt = null;
  let sampleId = "";
  let call;
  const socket = {
    send(text) {
      const msg = JSON.parse(text);
      if (msg.event === "checkpoint") {
        // Plivo reports a checkpoint once its audio has played; here at once.
        setImmediate(() => call.onMessage(JSON.stringify({ event: "playedStream", name: msg.name })));
        return;
      }
      if (msg.event !== "playAudio" || lastCallerAt === null || firstOutAt !== null) return;
      const at = firstAudible(new Uint8Array(Buffer.from(msg.media.payload, "base64")));
      if (at >= 0) firstOutAt = performance.now() + (at * MS_PER_S) / RATE;
    },
    close() {},
  };
  const grade = values.live
    ? engine.gradeTurn
    : (session) => engine.gradeTurn(session, { kind: "sample", id: sampleId });
  call = new CallSocket(createCall(opening), socket, {
    clip: readClip,
    tts: null,
    grade,
    setTimer: (fn, ms) => setTimeout(fn, ms).unref(),
  });
  call.onMessage(JSON.stringify({ event: "start", start: { streamId: "latency", callId: "latency" } }));

  const results = [];
  const count = Math.min(Number(values.count), types.FACT_ORDER.length);
  for (const factId of types.FACT_ORDER.slice(0, count)) {
    sampleId = samples.sampleId(factId, lang, values.kind);
    while (call.state.phase !== "listening") await sleep(FRAME_MS);
    const clip = new Uint8Array(readFileSync(join(process.cwd(), "evals", "fixtures", "tel", `${sampleId}.ulaw`)));
    const lastFrame = lastAudibleFrame(clip);
    const silence = new Uint8Array(FRAME_BYTES).fill(MULAW_SILENCE);
    const frames = [
      ...Array.from({ length: LEAD_IN_FRAMES }, () => silence),
      ...Array.from({ length: Math.ceil(clip.length / FRAME_BYTES) }, (_, i) => clip.subarray(i * FRAME_BYTES, (i + 1) * FRAME_BYTES)),
      ...Array.from({ length: TAIL_FRAMES }, () => silence),
    ];
    lastCallerAt = null;
    firstOutAt = null;
    // Absolute pacing, so sleeps do not drift.
    const start = performance.now();
    for (const [i, frame] of frames.entries()) {
      await sleep(start + i * FRAME_MS - performance.now());
      call.onMessage(media(frame));
      if (i === LEAD_IN_FRAMES + lastFrame) lastCallerAt = performance.now();
      if (firstOutAt !== null) break;
    }
    while (firstOutAt === null && performance.now() - start < frames.length * FRAME_MS + MS_PER_S * 10) {
      await sleep(FRAME_MS);
    }
    const ms = firstOutAt === null ? null : Math.round(firstOutAt - lastCallerAt);
    results.push({ sample: sampleId, ms });
    console.info(`${sampleId}\t${ms === null ? "no reply" : `${ms} ms`}`);
    if (call.state.phase === "ended" || call.state.phase === "closing") break;
  }
  call.onClose();
  const times = results.map((r) => r.ms).filter((ms) => ms !== null).sort((a, b) => a - b);
  if (times.length > 0) {
    const median = times[Math.floor(times.length / 2)];
    console.info(`turns ${times.length}  median ${median} ms  max ${times.at(-1)} ms  (${values.live ? "live" : "keyless"})`);
  }
  process.exit(times.length === results.length ? 0 : 1);
}

await measure();
