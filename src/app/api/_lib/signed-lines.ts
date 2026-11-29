import { createHmac, timingSafeEqual } from "node:crypto";
import type { TurnLines } from "@/core/call-watch";
import type { SpokenLine } from "@/core/guard";
import type { Lang } from "@/core/types";
import { linesFromInstructions, linesToInstructions } from "@/core/voice-rules";
import { getConfig } from "@/lib/config";

// The call's session instructions are the one message every connection to the
// call can read, so the turn's lines travel there. The browser can write that
// field too, which is why the lines carry a signature only the server can make.

const REFERENCE_RE = /^Reference (\d+)\.([\w-]+) \(never say this line\)\.$/mu;

function mac(lines: readonly SpokenLine[], seq: number): string {
  const body = lines.map((l) => `${l.freedom}:${l.text}`).join("\n");
  return createHmac("sha256", getConfig().sessionSecret).update(`lines:${seq}\n${body}`).digest("base64url");
}

/** Instructions carrying the turn's lines and the server's signature over them. */
export function signedInstructions(lines: readonly SpokenLine[], lang: Lang, seq: number): string {
  const body = linesToInstructions(lines, lang);
  return `${body}\n\nReference ${seq}.${mac(linesFromInstructions(body), seq)} (never say this line).`;
}

/** The lines in these instructions, or null unless the server signed exactly them. */
export function readSignedInstructions(instructions: string): TurnLines | null {
  const reference = REFERENCE_RE.exec(instructions);
  if (!reference) {
    return null;
  }
  const seq = Number(reference[1]);
  const lines = linesFromInstructions(instructions);
  const given = Buffer.from(reference[2], "base64url");
  const expected = Buffer.from(mac(lines, seq), "base64url");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return null;
  }
  return { lines, seq };
}
