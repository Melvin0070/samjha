import { LANGS } from "@/core/types";
import type { Lang } from "@/core/types";
import { getTts } from "@/providers/registry";
import { rateLimited } from "../_lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_TEXT = 600;

export async function POST(request: Request) {
  if (rateLimited("tts", request)) {
    return Response.json({ error: "rate limited" }, { status: 429 });
  }
  let body: { text?: unknown; lang?: unknown };
  try {
    body = (await request.json()) as { text?: unknown; lang?: unknown };
  } catch {
    return Response.json({ error: "invalid json" }, { status: 400 });
  }
  const text = typeof body.text === "string" ? body.text.trim() : "";
  if (text === "" || text.length > MAX_TEXT || !LANGS.includes(body.lang as Lang)) {
    return Response.json({ error: "text (1-600 chars) and lang required" }, { status: 400 });
  }
  const tts = getTts();
  if (!tts) {
    return Response.json({ error: "key not set", layer: "tts" }, { status: 503 });
  }
  try {
    const { audio, mime } = await tts.speak(text, { lang: body.lang as Lang });
    return new Response(audio, { headers: { "Content-Type": mime, "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ error: "tts failed", layer: "tts" }, { status: 502 });
  }
}
