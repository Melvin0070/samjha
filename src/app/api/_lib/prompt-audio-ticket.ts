import { createHmac, timingSafeEqual } from "node:crypto";
import { forbiddenSpeech } from "@/core/forbidden-speech";
import type { Lang } from "@/core/types";
import { getConfig } from "@/lib/config";

export const MAX_PROMPT_AUDIO_TEXT = 600;
const TICKET_TTL_MS = 15 * 60 * 1000;
const TICKET_PATTERN = /^(\d{13})\.([A-Za-z0-9_-]{43})$/u;

function mac(text: string, lang: Lang, expires: number): Buffer {
  return createHmac("sha256", getConfig().sessionSecret)
    .update(JSON.stringify(["samjha:prompt-audio:v1", expires, lang, text]))
    .digest();
}

export function promptAudioTicket(text: string, lang: Lang, now = Date.now()): string | undefined {
  if (!text || text.length > MAX_PROMPT_AUDIO_TEXT || forbiddenSpeech(text)) return undefined;
  const expires = now + TICKET_TTL_MS;
  return `${expires}.${mac(text, lang, expires).toString("base64url")}`;
}

export function verifyPromptAudio(ticket: unknown, text: string, lang: Lang, now = Date.now()): boolean {
  if (typeof ticket !== "string") return false;
  const match = TICKET_PATTERN.exec(ticket);
  if (!match) return false;
  const expires = Number(match[1]);
  if (expires <= now || expires > now + TICKET_TTL_MS || forbiddenSpeech(text)) return false;
  const signature = Buffer.from(match[2], "base64url");
  const expected = mac(text, lang, expires);
  return signature.length === expected.length && timingSafeEqual(signature, expected);
}
