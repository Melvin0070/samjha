import { LOANS, SEED_LOAN } from "@/core/loan";
import { keepWords, NEED_QUESTIONS, needEnglish, needText, readNeedAmount } from "@/core/need";
import type { NeedLine, NeedQuestion } from "@/core/need";
import { LANGS } from "@/core/types";
import type { Lang } from "@/core/types";
import type { Prompt } from "@/lib/api-types";
import { getAsrSources } from "@/providers/registry";
import { guarded, jsonError, MAX_TURN_BYTES, readFormCapped } from "../_lib/guard";
import { hearAll } from "../_lib/hear";
import { signingPromptClip } from "../_lib/prompt-clip";
import { issuedPrompt } from "../_lib/prompts";
import { publicUrlIfExists } from "../_lib/public-files";
import { rateLimited } from "../_lib/rate-limit";

// R-NEED-8: her application answers, heard and handed back. Nothing is stored, signed or graded here;
// the answers reach the record only when a signing check starts with them (POST /api/session).

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_ANSWER_CHARS = 500;
const MAX_AUDIO_BYTES = 2 * 1024 * 1024;

export interface NeedQuestions {
  questions: { question: NeedQuestion; prompt: Prompt; textEn: string }[];
  /** Asked when the amount was not clear. */
  amountAgain: Prompt;
}

export interface NeedHeard {
  /** Her words, trimmed only. */
  heard: string;
  /** The one figure every recogniser agreed on; null for the other questions and when it was not clear. */
  amount: number | null;
  /** Nothing was heard, or the amount was not clear: ask her again. */
  again: boolean;
}

const isLang = (value: unknown): value is Lang => LANGS.includes(value as Lang);
const isQuestion = (value: unknown): value is NeedQuestion => NEED_QUESTIONS.includes(value as NeedQuestion);

export const GET = guarded((request: Request) => {
  const query = new URL(request.url).searchParams;
  const lang = query.get("lang");
  const loanId = query.get("loan") ?? SEED_LOAN.id;
  if (!isLang(lang) || !Object.hasOwn(LOANS, loanId)) {
    return Promise.resolve(jsonError("lang and a known loan are required", 400));
  }
  const loan = LOANS[loanId];
  const line = (name: NeedLine): Prompt => {
    const text = needText(lang, loan, name);
    return issuedPrompt(text, lang, publicUrlIfExists(signingPromptClip(lang, text)));
  };
  const body: NeedQuestions = {
    questions: NEED_QUESTIONS.map((question) => ({ question, prompt: line(question), textEn: needEnglish(loan, question) })),
    amountAgain: line("amountAgain"),
  };
  return Promise.resolve(Response.json(body));
});

export const POST = guarded(async (request: Request) => {
  const form = await readFormCapped(request, MAX_TURN_BYTES);
  if (form instanceof Response) {
    return form;
  }
  if (rateLimited("need", request)) {
    return jsonError("rate limited", 429);
  }
  const lang = form.get("lang");
  const question = form.get("question");
  if (!isLang(lang) || !isQuestion(question)) {
    return jsonError("lang and question are required", 400);
  }
  const audio = form.get("audio");
  const text = form.get("text");
  let readings: string[];
  if (audio instanceof Blob && audio.size > 0) {
    if (audio.size > MAX_AUDIO_BYTES) {
      return jsonError("audio too large", 413);
    }
    const recognisers = getAsrSources();
    if (recognisers.length === 0) {
      return jsonError("key not set", 503, "asr");
    }
    readings = (await hearAll(recognisers, audio, { lang })).map((r) => r.text);
    if (readings.length === 0) {
      return jsonError("speech recognition failed", 502, "asr");
    }
  } else if (typeof text === "string") {
    readings = [text];
  } else {
    return jsonError("send audio or text", 400);
  }
  const heard = keepWords(readings[0] ?? "").slice(0, MAX_ANSWER_CHARS);
  const figure = question === "amount" ? readNeedAmount(readings) : null;
  // `/api/session` takes whole rupees only, so a half-heard "ढाई" (2.5) is asked again and never kept.
  const amount = figure !== null && Number.isSafeInteger(figure) && figure > 0 ? figure : null;
  const body: NeedHeard = { heard, amount, again: heard === "" || (question === "amount" && amount === null) };
  return Response.json(body);
});
