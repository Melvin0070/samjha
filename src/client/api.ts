import type { NeedHeard, NeedQuestions } from "@/app/api/need/route";
import type { NeedQuestion } from "@/core/need";
import type { FactId, Lang, StatedNeed } from "@/core/types";
import { takeIdentity } from "@/identity/handoff";
import type {
  AskResponse,
  CreateSessionRequest,
  HealthResponse,
  Prompt,
  ReleaseResponse,
  SampleAnswer,
  SessionResponse,
  TurnResponse,
} from "@/lib/api-types";

export const SEED_LOAN_ID = "loan-sunita-001";

const HTTP_SERVICE_UNAVAILABLE = 503;

export class ApiError extends Error {
  readonly status: number;
  readonly body: unknown;

  constructor(status: number, body: unknown, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.body = body;
  }
}

async function readBody(res: Response): Promise<unknown> {
  const type = res.headers.get("content-type") ?? "";
  if (type.includes("application/json")) {
    try {
      return await res.json();
    } catch {
      return null;
    }
  }
  return res.text().catch(() => null);
}

function errorMessage(body: unknown, status: number): string {
  if (body && typeof body === "object" && "error" in body) {
    const err = (body as { error: unknown }).error;
    if (typeof err === "string") return err;
  }
  return `Request failed (${status})`;
}

async function request<T>(input: string, init?: RequestInit): Promise<T> {
  const res = await fetch(input, init);
  const body = await readBody(res);
  if (!res.ok) throw new ApiError(res.status, body, errorMessage(body, res.status));
  return body as T;
}

/** The server answers 503 `{ error: "key not set", layer }` when a keyed layer has no key. */
export function isKeyNotSet(err: unknown, layer?: string): boolean {
  if (!(err instanceof ApiError) || err.status !== HTTP_SERVICE_UNAVAILABLE) return false;
  const body = err.body as { error?: unknown; layer?: unknown } | null;
  if (!body || body.error !== "key not set") return false;
  return layer === undefined || body.layer === undefined || body.layer === layer;
}

export function getHealth(signal?: AbortSignal): Promise<HealthResponse> {
  return request<HealthResponse>("/api/health", { signal, cache: "no-store" });
}

export function createSession(
  lang: Lang,
  loanId: string = SEED_LOAN_ID,
  flow?: CreateSessionRequest["flow"],
  understanding?: boolean,
  need?: StatedNeed | null,
): Promise<SessionResponse> {
  // The setup page's camera step leaves its signed result here; one session spends it (R-ID-18).
  const identity = takeIdentity();
  const payload: CreateSessionRequest = { loanId, lang, flow, ...(understanding && { understanding }), ...(need && { need }), ...(identity && { identity }) };
  return request<SessionResponse>("/api/session", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export function reviseLoan(token: string): Promise<SessionResponse> {
  return request<SessionResponse>("/api/session/revise", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ token }),
  });
}

export type TurnInput = (
  | { kind: "audio"; blob: Blob; overSamjha?: boolean }
  | { kind: "text"; text: string }
  | { kind: "sample"; id: string }
) & {
  /** When the phone held this answer offline, ISO 8601 (R-OFF-5). */
  heldAt?: string;
};

export function postTurn(token: string, input: TurnInput): Promise<TurnResponse> {
  const form = new FormData();
  form.set("token", token);
  if (input.kind === "audio") {
    const ext = input.blob.type.includes("wav") ? "wav" : "webm";
    form.set("audio", input.blob, `answer.${ext}`);
    if (input.overSamjha) form.set("overSamjha", "1");
  } else if (input.kind === "text") {
    form.set("text", input.text);
  } else {
    form.set("sample", input.id);
  }
  if (input.heldAt) form.set("heldAt", input.heldAt);
  return request<TurnResponse>("/api/turn", { method: "POST", body: form });
}

export async function getSamples(
  fact: FactId,
  lang: Lang,
  loanId: string = SEED_LOAN_ID,
  phase?: "consent" | "recheck" | "whatif",
): Promise<SampleAnswer[]> {
  const query = new URLSearchParams({ fact, lang, loan: loanId });
  if (phase) query.set("phase", phase);
  const body = await request<SampleAnswer[] | { samples: SampleAnswer[] }>(
    `/api/samples?${query.toString()}`,
  );
  return Array.isArray(body) ? body : body.samples;
}

/** A refusal is a normal answer, so a 4xx carrying a ReleaseResponse body is returned, not thrown. */
export async function postRelease(token: string): Promise<ReleaseResponse> {
  const res = await fetch("/api/release", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ token }),
  });
  const body = await readBody(res);
  if (body && typeof body === "object" && "released" in body) return body as ReleaseResponse;
  throw new ApiError(res.status, body, errorMessage(body, res.status));
}

export async function fetchTts({ text, lang, audioTicket }: Prompt, signal?: AbortSignal): Promise<Blob> {
  const res = await fetch("/api/tts", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ text, lang, audioTicket }),
    signal,
  });
  if (!res.ok) {
    const body = await readBody(res);
    throw new ApiError(res.status, body, errorMessage(body, res.status));
  }
  return res.blob();
}

/** Ask Samjha: her question about the loan, spoken or typed, answered from her record. */
export function postAsk(token: string, question: { kind: "audio"; blob: Blob } | { kind: "text"; text: string }): Promise<AskResponse> {
  const form = new FormData();
  form.set("token", token);
  if (question.kind === "audio") {
    const ext = question.blob.type.includes("wav") ? "wav" : "webm";
    form.set("audio", question.blob, `question.${ext}`);
  } else {
    form.set("text", question.text);
  }
  return request<AskResponse>("/api/ask", { method: "POST", body: form });
}

/** The four application questions in her language (R-NEED-8). */
export function getNeedQuestions(lang: Lang, loanId: string, signal?: AbortSignal): Promise<NeedQuestions> {
  return request<NeedQuestions>(`/api/need?${new URLSearchParams({ lang, loan: loanId }).toString()}`, { signal });
}

export function postNeed(lang: Lang, question: NeedQuestion, answer: string | Blob): Promise<NeedHeard> {
  const form = new FormData();
  form.set("lang", lang);
  form.set("question", question);
  if (typeof answer === "string") form.set("text", answer);
  else form.set("audio", answer, "answer.wav");
  return request<NeedHeard>("/api/need", { method: "POST", body: form });
}
