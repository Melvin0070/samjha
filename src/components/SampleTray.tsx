"use client";

import { useEffect, useId, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import type { FactId, Lang } from "@/core/types";
import type { SampleAnswer } from "@/lib/api-types";
import { getSamples } from "@/client/api";
import { KeyboardIcon } from "./icons";

const KIND_LABEL: Record<SampleAnswer["kind"], string> = {
  correct: "correct",
  wrong: "wrong",
  coached: "coached",
  unsure: "unsure",
};

interface Props {
  factId: FactId;
  lang: Lang;
  open: boolean;
  disabled: boolean;
  onToggle: () => void;
  onSample: (sample: SampleAnswer) => void;
  onText: (text: string) => void;
}

type Load =
  | { state: "loading"; key: string }
  | { state: "ready"; key: string; samples: SampleAnswer[] }
  | { state: "error"; key: string };

export function SampleTray({ factId, lang, open, disabled, onToggle, onSample, onText }: Props) {
  const key = `${factId}:${lang}`;
  const [load, setLoad] = useState<Load>({ state: "loading", key });
  const [typed, setTyped] = useState("");
  const panelId = useId();
  const inputId = useId();

  useEffect(() => {
    if (!open) return;
    let live = true;
    getSamples(factId, lang)
      .then((samples) => {
        if (live) setLoad({ state: "ready", key, samples });
      })
      .catch(() => {
        if (live) setLoad({ state: "error", key });
      });
    return () => {
      live = false;
    };
  }, [open, factId, lang, key]);

  const current: Load = load.key === key ? load : { state: "loading", key };

  const submitTyped = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const text = typed.trim();
    if (!text || disabled) return;
    onText(text);
    setTyped("");
  };

  let body: ReactNode;
  if (current.state === "loading") {
    body = <p className="tray-status">Loading sample answers…</p>;
  } else if (current.state === "error") {
    body = <p className="tray-status">Sample answers are unavailable right now. Type her answer below instead.</p>;
  } else if (current.samples.length === 0) {
    body = <p className="tray-status">No samples for this fact. Type her answer below.</p>;
  } else {
    body = (
      <ul className="chips">
        {current.samples.map((s) => (
          <li key={s.id}>
            <button
              type="button"
              className="chip"
              data-kind={s.kind}
              disabled={disabled}
              onClick={() => onSample(s)}
            >
              <span className="chip-label" lang={lang}>
                {s.label}
              </span>
              <span className="chip-kind">{KIND_LABEL[s.kind]}</span>
            </button>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <section className="tray" aria-label="Sample answers">
      <button
        type="button"
        className="tray-toggle"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={onToggle}
      >
        {open ? "Hide sample answers" : "Try a sample answer"}
      </button>
      {open && (
        <div id={panelId} className="tray-panel">
          <p className="tray-hint">No mic? Tap an answer to play it as if she said it.</p>
          {body}
          <form className="type-form" onSubmit={submitTyped}>
            <label htmlFor={inputId} className="type-label">
              <KeyboardIcon className="type-icon" />
              Type instead
            </label>
            <div className="type-row">
              <input
                id={inputId}
                className="type-input"
                lang={lang}
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                placeholder="आठ सौ सत्तर, मंगल को"
                autoComplete="off"
                disabled={disabled}
              />
              <button type="submit" className="type-send" disabled={disabled || typed.trim() === ""}>
                Send
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
}
