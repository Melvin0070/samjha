"use client";

import Image from "next/image";
import { useState } from "react";
import type { Lang } from "@/core/types";
import { IdentityCheck } from "../identity/IdentityCheck";

interface Props {
  lang: Lang;
  noVoice: boolean;
  starting: boolean;
  startError: string | null;
  onStart: () => void;
  onBack: () => void;
}

/** The camera is announced and may be refused before the first question; either way the check goes on (R-ID-15). */
export function CameraStep({ lang, noVoice, starting, startError, onStart, onBack }: Props) {
  const [answered, setAnswered] = useState(false);
  return (
    <div className="step-grid">
      <section className="scene">
        <Image className="scene-art" src="/scenes/say.webp" alt="" fill sizes="(min-width: 900px) 520px, 100vw" />
        <h1>Let her know the camera is next.</h1>
      </section>
      <div className="desk">
        <p className="muted">Hand her the phone and read this out. She can refuse, and the check still runs.</p>
        <IdentityCheck lang={lang} onDone={() => setAnswered(true)} />
        <div className="dock">
          {answered && (
            <>
              <button type="button" className="key key-wide" disabled={starting} onClick={onStart}>
                {starting ? "Starting…" : "Start the check"}
              </button>
              {noVoice && <p className="stories-label">Speech recognition key not set. You will type her answers in the officer panel.</p>}
            </>
          )}
          {startError && <p className="alert" role="alert">{startError}</p>}
          <button type="button" className="link-btn" onClick={onBack}>Back to her need</button>
        </div>
      </div>
    </div>
  );
}
