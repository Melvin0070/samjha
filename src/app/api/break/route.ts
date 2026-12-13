import { gradeDeterministic } from "@/core/grader";
import { agree } from "@/core/guard";
import { SEED_LOAN } from "@/core/loan";
import { createSession } from "@/core/session";
import { FACT_ORDER, LANGS } from "@/core/types";
import type { FactId, Lang, SessionState } from "@/core/types";
import { guarded, jsonError, MAX_TURN_BYTES, readFormCapped } from "../_lib/guard";
import { rateLimited } from "../_lib/rate-limit";
import { type Answer, gradeTurn } from "../_lib/turn-engine";

// R-GUARD-11: a mentor's answer goes through the same engine as the check, against a throwaway
// seed session. Nothing is signed, stored or committed, so this route can release nothing.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const BREAK_SESSION_ID = "break-it";

export interface BreakReading {
  provider: string;
  text: string;
  numbers: number[];
}

export interface BreakResult {
  factId: FactId;
  /** "typed" when no recogniser ran, else "spoken". */
  input: "typed" | "spoken";
  readings: BreakReading[];
  /** "single" means one reading only, so the guard's agreement rule did not apply. */
  agreement: "agree" | "disagree" | "single";
  numbersFound: number[];
  numericOk: boolean | null;
  injection: boolean;
  rejected: string | null;
  meaningSource: string;
  conceptsMissing: string[];
  reason: string;
  verdict: string;
  /** The answer moved the throwaway session to the next fact. Nothing is released either way. */
  wouldAdvance: boolean;
}

function sessionAt(factId: FactId, lang: Lang): SessionState {
  const state = createSession(SEED_LOAN, lang, BREAK_SESSION_ID, new Date().toISOString()).state;
  return { ...state, factIndex: FACT_ORDER.indexOf(factId) };
}

function answerOf(form: FormData): Answer | null {
  const audio = form.get("audio");
  if (audio instanceof Blob) {
    return { kind: "audio", audio };
  }
  const text = form.get("text");
  return typeof text === "string" ? { kind: "text", text } : null;
}

export const POST = guarded(async (request: Request) => {
  const form = await readFormCapped(request, MAX_TURN_BYTES);
  if (form instanceof Response) {
    return form;
  }
  if (rateLimited("turn", request)) {
    return jsonError("rate limited", 429);
  }
  const factId = form.get("fact") as FactId;
  const lang = (form.get("lang") ?? "hi") as Lang;
  if (!FACT_ORDER.includes(factId) || !LANGS.includes(lang)) {
    return jsonError("fact and lang are required", 400);
  }
  const answer = answerOf(form);
  if (!answer) {
    return jsonError("send audio or text", 400);
  }
  const state = sessionAt(factId, lang);
  const graded = await gradeTurn(state, answer);
  if (!graded.ok) {
    return jsonError(graded.error, graded.status, graded.layer);
  }
  const { grade, heard, asrProvider, sources } = graded;
  const readingsIn = sources ?? [{ provider: asrProvider, text: heard }];
  const readings = readingsIn.map((r) => ({
    provider: r.provider,
    text: r.text,
    numbers: gradeDeterministic(factId, r.text, state.loan).numbers,
  }));
  const second = sources?.[1];
  const det = grade.deterministic;
  const body: BreakResult = {
    factId,
    input: answer.kind === "text" ? "typed" : "spoken",
    readings,
    agreement: agree(det, second ? gradeDeterministic(factId, second.text, state.loan) : null),
    numbersFound: det.numbers,
    numericOk: det.numericOk,
    injection: det.injection,
    rejected: det.rejected ?? null,
    meaningSource: grade.meaning.source,
    conceptsMissing: grade.owed,
    reason: grade.reason,
    verdict: graded.result.state.ledger.findLast((t) => t.speaker === "borrower")?.verdict ?? grade.verdict,
    wouldAdvance: graded.result.state.factIndex > state.factIndex,
  };
  return Response.json(body);
});
