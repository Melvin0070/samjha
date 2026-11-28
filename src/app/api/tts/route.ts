import { LANGS } from "@/core/types";
import type { Lang } from "@/core/types";
import { isDevanagariDominant, stripInvisible } from "@/lib/sanitize";
import { getTts } from "@/providers/registry";
import { guarded, jsonError, readJsonObject } from "../_lib/guard";
import { rateLimited } from "../_lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_TEXT = 400;

export const POST = guarded(async (request: Request) => {
  if (rateLimited("tts", request)) {
    return jsonError("rate limited", 429);
  }
  const body = await readJsonObject(request);
  if (body instanceof Response) {
    return body;
  }
  const text = typeof body.text === "string" ? stripInvisible(body.text).trim() : "";
  if (text === "" || text.length > MAX_TEXT || !LANGS.includes(body.lang as Lang)) {
    return jsonError("text (1-400 chars) and lang required", 400);
  }
  // Samjha only speaks Devanagari; refusing the rest keeps this from being a free speech proxy.
  if (!isDevanagariDominant(text)) {
    return jsonError("text must be Devanagari", 400);
  }
  const tts = getTts();
  if (!tts) {
    return jsonError("key not set", 503, "tts");
  }
  try {
    const { audio, mime } = await tts.speak(text, { lang: body.lang as Lang });
    return new Response(audio, { headers: { "Content-Type": mime, "Cache-Control": "no-store" } });
  } catch {
    return jsonError("tts failed", 502, "tts");
  }
});
