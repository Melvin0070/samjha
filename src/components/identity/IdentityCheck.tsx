"use client";

import { useEffect, useRef, useState } from "react";
import type { Lang } from "@/core/types";
import type { Challenge, IdentityResult, Sample } from "@/identity/liveness";
import { keepIdentity } from "@/identity/handoff";

const REST_MS = 1500;
const MOVE_MS = 2500;
const FRAME_MS = 100;

const TEXT: Record<Lang, { announce: string; allow: string; refuse: string; rest: string; left: string; right: string; mouth: string }> = {
  hi: {
    announce: "अब कैमरा चालू होगा, यह देखने के लिए कि आप खुद बोल रही हैं। कोई फोटो फ़ोन से बाहर नहीं जाती। आप मना कर सकती हैं, जाँच फिर भी चलेगी।",
    allow: "कैमरा चालू करें",
    refuse: "मना करें",
    rest: "सीधे कैमरे की ओर देखिए",
    left: "सिर अपनी बाईं ओर घुमाइए",
    right: "सिर अपनी दाईं ओर घुमाइए",
    mouth: "मुँह खोलकर 'आ' कहिए",
  },
  bho: {
    announce: "अब कैमरा चालू होई, ई देखे खातिर कि रउआ खुदे बोलत बानी। कवनो फोटो फोन से बाहर ना जाई। रउआ मना कर सकत बानी, जाँच तबो चली।",
    allow: "कैमरा चालू करीं",
    refuse: "मना करीं",
    rest: "सीधा कैमरा ओर देखीं",
    left: "माथा अपना बाईं ओर घुमाईं",
    right: "माथा अपना दाईं ओर घुमाईं",
    mouth: "मुँह खोल के 'आ' कहीं",
  },
  mai: {
    announce: "आब कैमरा चालू हएत, ई देखबाक लेल जे अहाँ स्वयं बजैत छी। कोनो फोटो फोन सँ बाहर नहि जाएत। अहाँ मना क' सकैत छी, जाँच तैयो चलत।",
    allow: "कैमरा चालू करू",
    refuse: "मना करू",
    rest: "सोझे कैमरा दिस देखू",
    left: "माथ अपन बामा दिस घुमाउ",
    right: "माथ अपन दहिना दिस घुमाउ",
    mouth: "मुँह खोलि क' 'आ' कहू",
  },
};

const CASE_LABEL: Record<IdentityResult["case"], string> = {
  live: "Live person: head turn and mouth movement seen",
  doubtful: "Doubtful: sent to a person for review",
  refused: "Camera refused: sent to a person",
  no_camera: "No camera: sent to a person",
  model_failed: "Face model did not load: sent to a person",
};

type Step = { kind: "ask" } | { kind: "running"; say: string } | { kind: "done"; result: IdentityResult } | { kind: "error" };

async function post<T>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body ?? {}) });
  if (!res.ok) throw new Error(`${path} ${res.status}`);
  return (await res.json()) as T;
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Camera liveness on the phone (R-ID-15..18). Advisory: it never stops the six-term check. */
export function IdentityCheck({ lang, onDone }: { lang: Lang; onDone: () => void }) {
  const t = TEXT[lang];
  const [step, setStep] = useState<Step>({ kind: "ask" });
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);

  /** False once the step is left. A run still going then must turn the camera off and keep nothing. */
  const here = useRef(true);

  const stop = () => {
    for (const track of stream.current?.getTracks() ?? []) track.stop();
  };
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
      stop();
    };
  }, []);

  const finish = async (body: unknown) => {
    if (!here.current) return;
    try {
      const { signed, ...result } = await post<IdentityResult & { signed: string }>("/api/identity/result", body);
      if (!here.current) return;
      keepIdentity(signed);
      setStep({ kind: "done", result });
    } catch {
      if (!here.current) return;
      setStep({ kind: "error" });
    }
    onDone();
  };

  // Any other fault, such as no signal for the challenge, ends the step instead of leaving her at the camera.
  const start = () =>
    void run().catch(() => {
      stop();
      if (!here.current) return;
      setStep({ kind: "error" });
      onDone();
    });

  const run = async () => {
    if (!navigator.mediaDevices?.getUserMedia) return finish({ outcome: "no_camera" });
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" }, audio: false });
    } catch (err) {
      const refused = err instanceof DOMException && err.name === "NotAllowedError";
      return finish({ outcome: refused ? "refused" : "no_camera" });
    }
    if (!here.current) return stop();
    const el = video.current;
    if (!el) return finish({ outcome: "no_camera" });
    el.srcObject = stream.current;
    await el.play();
    setStep({ kind: "running", say: t.rest });
    let landmarker;
    try {
      const { loadLandmarker } = await import("@/identity/measure");
      landmarker = await loadLandmarker();
    } catch {
      stop();
      return finish({ outcome: "model_failed" });
    }
    const { sampleFrame } = await import("@/identity/measure");
    const { challenge, ticket } = await post<{ challenge: Challenge; ticket: string }>("/api/identity/challenge");
    const samples: Sample[] = [];
    if (!here.current) return landmarker.close();
    const collect = async (phase: Sample["phase"], say: string, ms: number) => {
      setStep({ kind: "running", say });
      const end = performance.now() + ms;
      while (here.current && performance.now() < end) {
        const s = sampleFrame(landmarker, el, phase);
        if (s) samples.push(s);
        await wait(FRAME_MS);
      }
    };
    await collect("rest", t.rest, REST_MS);
    for (const move of challenge.order) {
      const say = move === "mouth" ? t.mouth : t[challenge.turn];
      await collect(move, say, MOVE_MS);
    }
    landmarker.close();
    stop();
    return finish({ outcome: "measured", ticket, samples });
  };

  return (
    <section className="extra pop" aria-labelledby="identity-h">
      <h2 id="identity-h" className="visually-hidden">Camera check</h2>
      {step.kind === "ask" && (
        <>
          <p lang={lang} className="step-say">{t.announce}</p>
          <div className="extra-actions">
            <button type="button" lang={lang} className="key" onClick={start}>
              {t.allow}
            </button>
            <button type="button" lang={lang} className="key key-quiet" onClick={() => void finish({ outcome: "refused" })}>
              {t.refuse}
            </button>
          </div>
        </>
      )}
      <video ref={video} muted playsInline hidden={step.kind !== "running"} width={240} />
      {step.kind === "running" && (
        <p lang={lang} className="step-say" aria-live="polite">
          {step.say}
        </p>
      )}
      {step.kind === "done" && (
        <p>
          {CASE_LABEL[step.result.case]}. Face not matched to any photo.
        </p>
      )}
      {step.kind === "error" && <p>Identity step did not finish: sent to a person. The check goes on.</p>}
    </section>
  );
}
