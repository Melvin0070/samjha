import { LANGS } from "@/core/types";
import type { Lang } from "@/core/types";
import { isDevanagariDominant } from "@/lib/sanitize";
import { getTts } from "@/providers/registry";
import { guarded, jsonError, readJsonObject } from "../_lib/guard";
import { MAX_PROMPT_AUDIO_TEXT, verifyPromptAudio } from "../_lib/prompt-audio-ticket";
import { rateLimited } from "../_lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const POST = guarded(async (request: Request) => {
  if (rateLimited("tts", request)) {
    return jsonError("rate limited", 429);
  }
  const body = await readJsonObject(request);
  if (body instanceof Response) {
    return body;
  }
  const text = typeof body.text === "string" ? body.text : "";
  const lang = body.lang as Lang;
  if (text.length > MAX_PROMPT_AUDIO_TEXT || !LANGS.includes(lang) || !isDevanagariDominant(text)) {
    return jsonError("invalid prompt audio request", 400);
  }
  if (!verifyPromptAudio(body.audioTicket, text, lang)) {
    return jsonError("prompt was not issued or expired", 403);
  }
  const tts = getTts();
  if (!tts) {
    return jsonError("key not set", 503, "tts");
  }
  try {
    const { audio, mime } = await tts.speak(text, { lang });
    return new Response(audio, { headers: { "Content-Type": mime, "Cache-Control": "no-store" } });
  } catch {
    return jsonError("tts failed", 502, "tts");
  }
});
