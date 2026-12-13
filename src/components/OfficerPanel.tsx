"use client";

import { useEffect, useId, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import type { FactId, Lang } from "@/core/types";
import type { SampleAnswer } from "@/lib/api-types";
import { getSamples } from "@/client/api";
import { rupees } from "./facts";
import type { FactFace } from "./facts";
import { CrossIcon } from "./icons";

const KIND_TONE: Record<SampleAnswer["kind"], string> = {
  correct: "pass",
  wrong: "bad",
  coached: "void",
  unsure: "retry",
};

type Load =
  | { state: "loading"; key: string }
  | { state: "ready"; key: string; samples: SampleAnswer[] }
  | { state: "error"; key: string };

interface Props {
  open: boolean;
  onClose: () => void;
  factId: FactId;
  /** Sample answers exist for the seed loan only; for any other loan the tray is typed answers. */
  loanId: string;
  face: FactFace;
  lang: Lang;
  done: boolean;
  disabled: boolean;
  officerNote: string | null;
  notice: string | null;
  meta: string;
  micAvailable: boolean;
  onSample: (sample: SampleAnswer) => void;
  onText: (text: string) => void;
  onExit: () => void;
  /** How the server judged the last answer (R-VOICE-11). */
  judge?: ReactNode;
  /** A signing step with its own sample answer: the insurance choice, or the revised recheck. */
  phase?: "consent" | "recheck" | "whatif";
  /** Open while she chooses between what she asked for and the sanctioned loan (R-NEED-9). */
  amounts?: { wanted: number; sanctioned: number } | null;
}

export function OfficerPanel(props: Props) {
  const { open, onClose, factId, loanId, face, lang, done, disabled, officerNote, notice, meta, micAvailable, onSample, onText, onExit, judge, phase, amounts } = props;
  const key = `${factId}:${lang}:${phase ?? ""}`;
  const [load, setLoad] = useState<Load>({ state: "loading", key });
  const [typed, setTyped] = useState("");
  const inputId = useId();
  const trayId = useId();
  // Null until the officer touches the toggle, so a mic that fails mid-session still opens the tray.
  const [trayChoice, setTrayChoice] = useState<boolean | null>(null);
  const trayOpen = trayChoice ?? !micAvailable;

  useEffect(() => {
    let live = true;
    getSamples(factId, lang, loanId, phase)
      .then((samples) => {
        if (live) setLoad({ state: "ready", key, samples });
      })
      .catch(() => {
        if (live) setLoad({ state: "error", key });
      });
    return () => {
      live = false;
    };
  }, [loanId, factId, lang, key, phase]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const current: Load = load.key === key ? load : { state: "loading", key };

  const submitTyped = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const text = typed.trim();
    if (!text || disabled) return;
    onText(text);
    setTyped("");
    onClose();
  };

  let samples: ReactNode;
  if (amounts) {
    samples = (
      <ul className="samples">
        {[amounts.wanted, amounts.sanctioned].map((amount) => (
          <li key={amount}>
            <button type="button" className="sample" disabled={disabled} onClick={() => {
              onText(`${amount} रुपये`);
              onClose();
            }}>
              <span>She wants {rupees(amount)}</span>
            </button>
          </li>
        ))}
      </ul>
    );
  } else if (current.state === "loading") {
    samples = <p className="muted">Loading sample answers…</p>;
  } else if (current.state === "error") {
    samples = <p className="muted">Sample answers did not load. Type her answer instead.</p>;
  } else if (current.samples.length === 0) {
    samples = <p className="muted">No samples for this term. Type her answer instead.</p>;
  } else {
    samples = (
      <ul className="samples">
        {current.samples.map((s) => (
          <li key={s.id}>
            <button
              type="button"
              className="sample"
              disabled={disabled}
              onClick={() => {
                onSample(s);
                onClose();
              }}
            >
              <span lang={lang}>{s.label}</span>
              <span className="tag" data-tone={KIND_TONE[s.kind]}>
                {s.kind}
              </span>
            </button>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <>
      {open && <button type="button" className="scrim" aria-label="Close officer panel" onClick={onClose} />}
      <aside className="officer" data-open={open ? "yes" : "no"} aria-label="Officer panel">
        <div className="officer-head">
          <h2>Officer</h2>
          <button type="button" className="key key-quiet key-square phone-only" onClick={onClose} aria-label="Close">
            <CrossIcon />
          </button>
        </div>

        <div className="officer-fact">
          <span>{face.english}</span>
          <strong>{face.figure}</strong>
          <span>{face.officer}</span>
        </div>

        {officerNote && (
          <p className="alert" role="alert">
            {officerNote}
          </p>
        )}
        {notice && (
          <p className="alert" data-tone="info" role="status">
            {notice}
          </p>
        )}

        {judge}

        {!done && (
          <>
            <button
              type="button"
              className="tray-toggle"
              aria-expanded={trayOpen}
              aria-controls={trayId}
              onClick={() => setTrayChoice(!trayOpen)}
            >
              {micAvailable ? "No microphone? Answer without voice" : "Answer without voice"}
              <span aria-hidden="true">{trayOpen ? "−" : "+"}</span>
            </button>
            <div id={trayId} className="tray" hidden={!trayOpen}>
              <section>
                <h3 className="field-title">Sample answers</h3>
                {samples}
              </section>
              <form onSubmit={submitTyped}>
                <label htmlFor={inputId} className="field-title">
                  Or type her answer
                </label>
                <div className="type-row">
                  <input
                    id={inputId}
                    className="type-input"
                    lang={lang}
                    value={typed}
                    onChange={(e) => setTyped(e.target.value)}
                    placeholder="उसका जवाब"
                    autoComplete="off"
                    disabled={disabled}
                  />
                  <button type="submit" className="key key-small" disabled={disabled || typed.trim() === ""}>
                    Send
                  </button>
                </div>
              </form>
            </div>
          </>
        )}

        <p className="officer-meta">{meta}</p>
        <button type="button" className="link-btn" onClick={onExit}>
          End this check
        </button>
      </aside>
    </>
  );
}
