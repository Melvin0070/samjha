"use client";

import { useEffect, useRef, useState } from "react";
import { mulawDecode, TEL_RATE, wavOf } from "@/telephony/audio";
import type { DemoCall } from "@/telephony/demo";
import { VERDICT_EN } from "../facts";

interface Playback {
  url: string;
  turns: DemoCall["turns"];
  outcome: DemoCall["outcome"];
}

async function loadCall(signal: AbortSignal): Promise<Playback> {
  const response = await fetch("/api/tel/demo", { signal });
  if (!response.ok) throw new Error("Simulated call unavailable");
  const { mulaw, turns, outcome } = await response.json() as DemoCall;
  signal.throwIfAborted();
  const audio = Uint8Array.from(atob(mulaw), (byte) => byte.charCodeAt(0));
  const wav = wavOf(mulawDecode(audio), TEL_RATE);
  return { url: URL.createObjectURL(new Blob([wav], { type: "audio/wav" })), turns, outcome };
}

function Player() {
  const [playback, setPlayback] = useState<Playback | null>(null);
  const [failed, setFailed] = useState(false);
  const [current, setCurrent] = useState(0);
  const audio = useRef<HTMLAudioElement>(null);
  const list = useRef<HTMLOListElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    let url: string | undefined;
    loadCall(controller.signal).then((call) => {
      url = call.url;
      setPlayback(call);
    }).catch(() => {
      if (!controller.signal.aborted) setFailed(true);
    });
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, []);

  useEffect(() => {
    const row = list.current?.children[current];
    if (list.current && row instanceof HTMLElement) list.current.scrollTop = row.offsetTop;
  }, [current]);

  if (failed) return <p role="alert">The recording couldn’t play. Close the simulation and reopen it to retry.</p>;
  if (!playback) return <p role="status">Loading the recorded call…</p>;
  const { turns, outcome } = playback;
  return (
    <>
      <audio
        ref={audio}
        controls
        aria-label="Simulated Hindi call"
        className="my-3 w-full"
        src={playback.url}
        onError={() => setFailed(true)}
        onTimeUpdate={(event) => {
          const time = event.currentTarget.currentTime;
          setCurrent(turns.findLastIndex((turn) => turn.at <= time));
        }}
      />
      <ol className="relative max-h-72 overflow-y-auto" ref={list} aria-label="Call transcript. Select a turn to jump to it.">
        {turns.map((turn, index) => (
          <li key={turn.at}>
            <button
              type="button"
              aria-current={current === index ? "true" : undefined}
              className="block w-full border-l-2 border-transparent p-3 text-left aria-current:border-(--haldi) aria-current:bg-(--card)"
              onClick={() => {
                if (audio.current) audio.current.currentTime = turn.at;
              }}
            >
              <span className="block text-sm font-medium text-(--haldi)">
                {turn.speaker === "samjha" ? "Samjha" : "Sunita"}
                {turn.speaker === "borrower" && (
                  <span className="text-(--tota-soft)"> · {turn.fact?.replaceAll("_", " ")} · {VERDICT_EN[turn.verdict]}</span>
                )}
              </span>
              <span lang="hi">{turn.text}</span>
            </button>
          </li>
        ))}
      </ol>
      <p className="pt-3 text-sm">Simulated check · {outcome.replaceAll("_", " ")}</p>
    </>
  );
}

export function SimulatedCall() {
  const [open, setOpen] = useState(false);
  return (
    <details className="mx-auto my-4 w-full max-w-2xl border-y border-(--line) py-3" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className="cursor-pointer text-center font-medium text-(--haldi)">Listen to a simulated phone call · Hindi</summary>
      {open && (
        <>
          <p className="pt-2 text-center text-sm text-(--fg-soft)">Recorded voices. No phone is dialled and no money is sent.</p>
          <Player />
        </>
      )}
    </details>
  );
}
