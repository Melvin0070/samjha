import { SEED_LOAN } from "@/core/loan";
import { parseNumbers } from "@/core/numbers";
import { askRecord, lineEnglish, lineText } from "@/core/script";
import type { AskResponse } from "@/lib/api-types";
import { verifyToken } from "@/lib/token";
import { getAsrSources } from "@/providers/registry";
import { guarded, jsonError, MAX_TURN_BYTES, readFormCapped } from "../_lib/guard";
import { hearAll } from "../_lib/hear";
import { publicUrlIfExists } from "../_lib/public-files";
import { rateLimited } from "../_lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_QUESTION_CHARS = 300;
const MAX_AUDIO_BYTES = 2 * 1024 * 1024;
/** Counting words below this are not an amount, so they do not decide whether two readings agree. */
const SMALLEST_AMOUNT = 10;

function amounts(text: string): string {
  return [...new Set(parseNumbers(text))]
    .filter((n) => n >= SMALLEST_AMOUNT)
    .sort((a, b) => a - b)
    .join(",");
}

/**
 * R-ASK-1..4: Ask Samjha. Her question, spoken or typed, answered from her own
 * loan record and nothing else. It reads the signed session and changes nothing:
 * no fact, no ledger entry, no new token.
 */
export const POST = guarded(async (request: Request) => {
  const form = await readFormCapped(request, MAX_TURN_BYTES);
  if (form instanceof Response) {
    return form;
  }
  const token = form.get("token");
  const state = typeof token === "string" ? verifyToken(token) : null;
  if (!state) {
    return jsonError("invalid token", 401);
  }
  if (rateLimited("ask", request, state.id)) {
    return jsonError("rate limited", 429);
  }
  const { lang, loan } = state;
  const audio = form.get("audio");
  const text = form.get("text");
  let heard = "";
  let sources: AskResponse["sources"] = [];
  if (audio instanceof Blob && audio.size > 0) {
    if (audio.size > MAX_AUDIO_BYTES) {
      return jsonError("audio too large", 413);
    }
    const recognisers = getAsrSources();
    if (recognisers.length === 0) {
      return jsonError("key not set", 503, "asr");
    }
    const readings = await hearAll(recognisers, audio, { lang });
    if (readings.length === 0) {
      return jsonError("speech recognition failed", 502, "asr");
    }
    heard = (readings[0]?.text ?? "").slice(0, MAX_QUESTION_CHARS);
    sources = readings.map((r) => ({ provider: r.provider, text: r.text.slice(0, MAX_QUESTION_CHARS) }));
  } else if (typeof text === "string") {
    heard = text.trim().slice(0, MAX_QUESTION_CHARS);
    sources = [{ provider: "typed", text: heard }];
  } else {
    return jsonError("send audio or text", 400);
  }

  // The same rule as the check itself: an amount the two recognisers heard differently is not acted on.
  const second = sources[1]?.text;
  const unclear = heard.trim() === "" || (second !== undefined && amounts(heard) !== amounts(second));
  if (unclear) {
    const body: AskResponse = {
      heard,
      sources,
      topic: "unclear",
      answer: {
        text: lineText(lang, "say_again"),
        audioUrl: publicUrlIfExists(`/audio/${lang}/say_again.mp3`),
        lang,
        freedom: "verbatim",
      },
      answerEn: lineEnglish("say_again", loan),
    };
    return Response.json(body);
  }

  const answer = askRecord(heard, loan, lang);
  // The recordings were made for the seed loan's figures; another loan's answer is spoken fresh.
  const recorded = answer.lineId !== null && loan.id === SEED_LOAN.id;
  const body: AskResponse = {
    heard,
    sources,
    topic: answer.topic,
    answer: {
      text: answer.text,
      audioUrl: recorded ? publicUrlIfExists(`/audio/${lang}/${answer.lineId}.mp3`) : null,
      lang,
      freedom: "verbatim",
    },
    answerEn: answer.textEn,
  };
  return Response.json(body);
});
