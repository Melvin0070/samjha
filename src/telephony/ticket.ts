import { createHmac, timingSafeEqual } from "node:crypto";

// The stream's only protection until the upgrade's signature is confirmed (ADR 0011).
// Shape: base64url(callId) "." expiry in ms "." base64url(HMAC). Path-safe.
const TICKET_PURPOSE = "tel-stream-v1";
const CALL_ID_PATTERN = /^[A-Za-z0-9-]{1,64}$/;

function mac(callId: string, expiresAtMs: number, secret: string): string {
  return createHmac("sha256", secret)
    .update(`${TICKET_PURPOSE}|${callId}|${expiresAtMs}`)
    .digest("base64url");
}

export function signTicket(callId: string, expiresAtMs: number, secret: string): string {
  if (!CALL_ID_PATTERN.test(callId)) throw new Error("ticket: bad call id");
  const id = Buffer.from(callId).toString("base64url");
  return `${id}.${expiresAtMs}.${mac(callId, expiresAtMs, secret)}`;
}

export type TicketCheck =
  | { ok: true; callId: string }
  | { ok: false; reason: "malformed" | "bad-signature" | "expired" };

export function verifyTicket(ticket: string, secret: string, nowMs: number): TicketCheck {
  const parts = ticket.split(".");
  if (parts.length !== 3) return { ok: false, reason: "malformed" };
  const [id, exp, sig] = parts;
  const callId = Buffer.from(id, "base64url").toString();
  const expiresAtMs = Number(exp);
  if (!CALL_ID_PATTERN.test(callId) || !Number.isSafeInteger(expiresAtMs)) {
    return { ok: false, reason: "malformed" };
  }
  const expected = Buffer.from(mac(callId, expiresAtMs, secret));
  const got = Buffer.from(sig);
  if (got.length !== expected.length || !timingSafeEqual(got, expected)) {
    return { ok: false, reason: "bad-signature" };
  }
  if (nowMs >= expiresAtMs) return { ok: false, reason: "expired" };
  return { ok: true, callId };
}
