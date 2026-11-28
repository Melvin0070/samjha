import { createHmac, timingSafeEqual } from "node:crypto";
import { ledgerHead } from "@/core/ledger";
import type { SessionState, Turn } from "@/core/types";
import { getConfig } from "@/lib/config";

const MAX_TOKEN_CHARS = 200_000;

function sign(payload: string): Buffer {
  return createHmac("sha256", getConfig().sessionSecret).update(payload).digest();
}

export function signState(state: SessionState): string {
  const payload = Buffer.from(JSON.stringify(state), "utf8").toString("base64url");
  return `${payload}.${sign(payload).toString("base64url")}`;
}

function looksLikeState(value: unknown): value is SessionState {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const v = value as Record<string, unknown>;
  return (
    typeof v.id === "string" &&
    typeof v.loan === "object" &&
    Array.isArray(v.facts) &&
    Array.isArray(v.ledger) &&
    typeof v.factIndex === "number"
  );
}

export function verifyToken(token: string): SessionState | null {
  if (typeof token !== "string" || token.length > MAX_TOKEN_CHARS) {
    return null;
  }
  const parts = token.split(".");
  if (parts.length !== 2) {
    return null;
  }
  const [payload, sig] = parts;
  const given = Buffer.from(sig, "base64url");
  const expected = sign(payload);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    return looksLikeState(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

/** Binds the ledger head to the server secret so a printed record cannot be re-forged. */
export function sealLedgerHead(ledger: Turn[]): string {
  return createHmac("sha256", getConfig().sessionSecret)
    .update(`ledger:${ledgerHead(ledger)}`)
    .digest("base64url");
}
