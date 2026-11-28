"use client";

import { useCallback, useEffect, useRef } from "react";
import type { KeyboardEvent, MouseEvent, PointerEvent, ReactNode } from "react";
import { ListenIcon, MicIcon } from "./icons";

/** Presses shorter than this latch the key down (tap-to-toggle) instead of hold-to-talk. */
const TAP_THRESHOLD_MS = 350;
const METER_BARS = 5;

export type TalkState = "wait" | "ready" | "listening" | "thinking";

interface Props {
  state: TalkState;
  disabled: boolean;
  onStart: () => void;
  onEnd: () => void;
}

function isTalkKey(key: string): boolean {
  return key === " " || key === "Enter";
}

function face(state: TalkState): ReactNode {
  if (state === "listening") {
    return (
      <span className="meter">
        {Array.from({ length: METER_BARS }, (_, i) => (
          <i key={i} />
        ))}
      </span>
    );
  }
  if (state === "thinking") {
    return (
      <span className="dots">
        <i />
        <i />
        <i />
      </span>
    );
  }
  return state === "wait" ? <ListenIcon /> : <MicIcon />;
}

const LABEL: Record<TalkState, string> = {
  wait: "Samjha is speaking",
  ready: "दबाकर बोलिए (hold to talk)",
  listening: "बोलना बंद करें (stop recording)",
  thinking: "Checking the answer",
};

export function TalkKey({ state, disabled, onStart, onEnd }: Props) {
  const active = state === "listening";
  const pressedAt = useRef<number | null>(null);
  const latched = useRef(false);
  const handlers = useRef({ onStart, onEnd, disabled, active });

  useEffect(() => {
    handlers.current = { onStart, onEnd, disabled, active };
  }, [onStart, onEnd, disabled, active]);

  useEffect(() => {
    if (!active) latched.current = false;
  }, [active]);

  const begin = useCallback(() => {
    if (latched.current) {
      latched.current = false;
      // A latch whose recording never started (e.g. mic refused) must not eat the next press.
      if (handlers.current.active) {
        handlers.current.onEnd();
        return;
      }
    }
    if (handlers.current.disabled || pressedAt.current !== null) return;
    pressedAt.current = performance.now();
    handlers.current.onStart();
  }, []);

  const end = useCallback(() => {
    if (pressedAt.current === null) return;
    const held = performance.now() - pressedAt.current;
    pressedAt.current = null;
    if (held < TAP_THRESHOLD_MS) {
      latched.current = true;
      return;
    }
    handlers.current.onEnd();
  }, []);

  // Space anywhere on the page (outside inputs) also talks, so a laptop demo needs no aiming.
  useEffect(() => {
    const onDown = (e: globalThis.KeyboardEvent) => {
      if (e.key !== " " || e.repeat || e.target !== document.body) return;
      e.preventDefault();
      begin();
    };
    const onUp = (e: globalThis.KeyboardEvent) => {
      if (e.key !== " " || e.target !== document.body) return;
      e.preventDefault();
      end();
    };
    window.addEventListener("keydown", onDown);
    window.addEventListener("keyup", onUp);
    return () => {
      window.removeEventListener("keydown", onDown);
      window.removeEventListener("keyup", onUp);
    };
  }, [begin, end]);

  const onPointerDown = (e: PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    begin();
  };
  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (!isTalkKey(e.key)) return;
    // Suppresses the synthetic click so the key does not toggle twice.
    e.preventDefault();
    if (!e.repeat) begin();
  };
  const onKeyUp = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (!isTalkKey(e.key)) return;
    e.preventDefault();
    end();
  };
  // Assistive tech activates with a click that has no pointer or key events (detail 0): treat it as a toggle.
  const onClick = (e: MouseEvent<HTMLButtonElement>) => {
    if (e.detail !== 0) return;
    if (active) {
      latched.current = false;
      handlers.current.onEnd();
    } else if (!disabled) {
      latched.current = true;
      handlers.current.onStart();
    }
  };

  return (
    <button
      type="button"
      className="key talk-key"
      data-state={state}
      data-down={active ? "yes" : "no"}
      disabled={disabled && !active}
      aria-pressed={active}
      aria-label={LABEL[state]}
      onPointerDown={onPointerDown}
      onPointerUp={end}
      onPointerCancel={end}
      onKeyDown={onKeyDown}
      onKeyUp={onKeyUp}
      onClick={onClick}
      onContextMenu={(e) => e.preventDefault()}
    >
      {face(state)}
    </button>
  );
}
