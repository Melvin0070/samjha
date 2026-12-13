"use client";

import { useEffect, useState, type FormEvent } from "react";
import type { Lang } from "@/core/types";
import { createSession } from "@/client/api";
import type { OfficerCallback } from "@/telephony/officer-callbacks";
import type { CallView, CallViewState } from "@/telephony/place";
import { langLabel, VERDICT_EN } from "../facts";

const POLL_MS = 1500;

const STATE_EN: Record<CallViewState, string> = {
  ringing: "Ringing the demonstration phone…",
  no_answer: "Nobody answered.",
  on: "On the call.",
  passed: "She said all six terms back. The check is passed.",
  branch_review: "The call ended. A branch person will go through it with her.",
  not_finished: "The call ended before the check was finished.",
  changed: "She did not choose the insurance. The loan is held until the branch takes it off.",
  declined: "The call ended. She declined.",
};

const REVISED_EN = "She said the new amount back. The demonstration is complete; nothing is paid out.";

const OVER: ReadonlySet<CallViewState> = new Set(["no_answer", "passed", "branch_review", "not_finished", "changed", "declined"]);

async function json<T>(input: string, init?: RequestInit): Promise<T> {
  const response = await fetch(input, { ...init, cache: "no-store" });
  const body = (await response.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!response.ok || body === null) {
    throw new Error(body?.error ?? `request failed (${response.status})`);
  }
  return body;
}

function CallbackQueue() {
  const [available, setAvailable] = useState(false);
  const [loading, setLoading] = useState(false);
  const [callbacks, setCallbacks] = useState<OfficerCallback[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    json<{ available: boolean }>("/api/tel/callbacks")
      .then((body) => { if (live) setAvailable(body.available); })
      .catch(() => undefined);
    return () => { live = false; };
  }, []);

  async function load(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const code = new FormData(form).get("code");
    if (typeof code !== "string" || !code.trim()) return;
    form.reset();
    setLoading(true);
    setCallbacks(null);
    setError(null);
    try {
      const result = await json<{ callbacks: OfficerCallback[] }>("/api/tel/callbacks", {
        method: "POST", headers: { authorization: `Bearer ${code.trim()}` },
      });
      setCallbacks(result.callbacks);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Callback requests unavailable");
    } finally {
      setLoading(false);
    }
  }

  if (!available) return null;

  return (
    <div>
      <h3 className="stories-label">Callback requests</h3>
      <form className="flex flex-wrap items-end gap-2" onSubmit={(event) => void load(event)}>
        <label className="grid gap-1 text-sm">
          Officer code
          <input name="code" type="password" autoComplete="off" required className="rounded border px-2 py-1" />
        </label>
        <button type="submit" className="key key-quiet key-small" disabled={loading}>Show requests</button>
      </form>
      <p role="status">{error ?? (loading ? "Loading requests…" : callbacks?.length === 0 ? "No callback requests." : "")}</p>
      {callbacks && callbacks.length > 0 ? (
        <ul className="checks" aria-label="Pending callbacks">
          {callbacks.map(({ ref, lang, askedAt }) => (
            <li key={ref} className="check break-all">
              {langLabel(lang)} · <time dateTime={askedAt}>{new Date(askedAt).toLocaleString()}</time> · <span>Call {ref}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

/** The officer's view of a check run as a phone call. It shows where the call is and each graded turn, and never a number. */
export function CallPanel({ lang }: { lang: Lang }) {
  const [available, setAvailable] = useState(false);
  const [asking, setAsking] = useState(false);
  const [ref, setRef] = useState<string | null>(null);
  const [view, setView] = useState<CallView | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    json<{ available: boolean }>("/api/tel/call")
      .then((body) => {
        if (live) setAvailable(body.available);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    if (ref === null) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const poll = async () => {
      try {
        const seen = await json<CallView>(`/api/tel/call?ref=${encodeURIComponent(ref)}`);
        if (!live) return;
        setView(seen);
        if (OVER.has(seen.state)) return;
      } catch {
        // One missed poll is not the end of the call; the next one tries again.
      }
      if (live) timer = setTimeout(() => void poll(), POLL_MS);
    };
    void poll();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [ref]);

  if (!available) {
    return null;
  }

  const ask = async (wanted: { flow?: "signing"; revise?: string }) => {
    setAsking(true);
    setError(null);
    try {
      // A revised call belongs to the check that asked for the first one.
      const proof = wanted.revise && token ? token : (await createSession(lang)).token;
      const placed = await json<{ ref: string }>("/api/tel/call", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token: proof, ...wanted }),
      });
      setToken(proof);
      setView(null);
      setRef(placed.ref);
    } catch (err) {
      setError(err instanceof Error ? err.message : "the call could not be placed");
    } finally {
      setAsking(false);
    }
  };

  const status = (seen: CallView): string => (seen.state === "passed" && seen.insurance === "removed" ? REVISED_EN : STATE_EN[seen.state]);
  const busy = asking || (ref !== null && (view === null || !OVER.has(view.state)));

  return (
    <section className="stories" aria-labelledby="call-h">
      <h2 id="call-h" className="stories-label">
        or run the check as a phone call
      </h2>
      <button type="button" className="key key-quiet key-small" onClick={() => void ask({})} disabled={busy}>
        Ring the demonstration phone
      </button>{" "}
      <button type="button" className="key key-quiet key-small" onClick={() => void ask({ flow: "signing" })} disabled={busy}>
        Ring for the signing check
      </button>
      {ref !== null && view?.canRevise ? (
        <>
          {" "}
          <button type="button" className="key key-small" onClick={() => void ask({ revise: ref })} disabled={asking}>
            Remove the insurance and ring again
          </button>
        </>
      ) : null}
      <p className="stories-label" role="status" aria-live="polite">
        {error ?? (view ? status(view) : ref || asking ? STATE_EN.ringing : "It rings the team's own phone. No number is typed or shown.")}
      </p>
      {view && view.turns.length > 0 ? (
        <ol className="checks" aria-label="Graded answers on the call">
          {view.turns.map((turn) => (
            <li key={turn.seq} className="check" data-keyless={turn.verdict === "pass" ? "no" : "yes"}>
              {(turn.factId ?? "answer").replaceAll("_", " ")}: {VERDICT_EN[turn.verdict]}
            </li>
          ))}
        </ol>
      ) : null}
      <CallbackQueue />
    </section>
  );
}
