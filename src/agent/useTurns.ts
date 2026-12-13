"use client";

import { useCallback, useRef, useState } from "react";
import type { Verdict } from "@/core/types";
import type { ListenMode, SessionResponse, SessionView, TurnResponse } from "@/lib/api-types";
import { ApiError, postTurn } from "@/client/api";
import type { TurnInput } from "@/client/api";
import type { Judgement, Reading } from "./conversation";

function isTurnResponse(res: SessionResponse | TurnResponse): res is TurnResponse {
  return "heard" in res;
}

/** Session state shared by the live and recorded conversations: one place posts turns. */
export function useTurns(initial: SessionResponse) {
  // The ref serves callbacks that outlive a render; the state serves the screen.
  const tokenRef = useRef(initial.token);
  const [token, setToken] = useState(initial.token);
  const [view, setView] = useState<SessionView>(initial.view);
  const [mode, setMode] = useState<ListenMode>(initial.mode);
  const [heard, setHeard] = useState<string | null>(null);
  const [readings, setReadings] = useState<Reading[]>([]);
  const [judge, setJudge] = useState<Judgement | null>(null);
  const [lastVerdict, setLastVerdict] = useState<Verdict | null>(null);
  const [officerNote, setOfficerNote] = useState<string | null>(initial.officerNote);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

  const apply = useCallback((res: SessionResponse | TurnResponse) => {
    tokenRef.current = res.token;
    setToken(res.token);
    setView(res.view);
    setMode(res.mode);
    setLastVerdict(res.lastVerdict);
    setOfficerNote(res.officerNote);
    if (isTurnResponse(res)) {
      setHeard(res.heard);
      setReadings(res.sources);
      setJudge({ reason: res.reason, checkMs: res.checkMs, timings: res.timings });
    }
  }, []);

  /** Takes a token the server re-issued outside a turn (the voice call's id rides in it). */
  const adoptToken = useCallback((next: string) => {
    tokenRef.current = next;
    setToken(next);
  }, []);

  /** Posts one answer; null when it could not be graded (the notice says why). */
  const post = useCallback(
    async (input: TurnInput): Promise<TurnResponse | null> => {
      if (busyRef.current) {
        return null;
      }
      busyRef.current = true;
      setBusy(true);
      setNotice(null);
      try {
        const res = await postTurn(tokenRef.current, input);
        apply(res);
        return res;
      } catch (err) {
        const detail = err instanceof ApiError ? ` (${err.message})` : "";
        setNotice(`Could not check that answer${detail}. Ask again.`);
        return null;
      } finally {
        busyRef.current = false;
        setBusy(false);
      }
    },
    [apply],
  );

  return { tokenRef, token, view, mode, heard, readings, judge, lastVerdict, officerNote, notice, setNotice, busy, busyRef, post, adoptToken };
}
