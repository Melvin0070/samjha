// The audio stream's address is public, so it carries a short-lived ticket we
// signed for one call. It goes in the path: a query string is not known to
// survive the carrier. Pure: the secret and the time are handed in.

import { createHmac, timingSafeEqual } from "node:crypto";

export const TICKET_TTL_MS = 60_000;

const SEPARATOR = ".";
const BASE = 36;

function sign(secret: string, body: string): string {
  return createHmac("sha256", secret).update(body).digest("base64url");
}

/** `callId` is the carrier's id for the call; the ticket opens a stream for that call only. */
export function mintTicket(secret: string, callId: string, nowMs: number, ttlMs: number = TICKET_TTL_MS): string {
  const body = `${Buffer.from(callId).toString("base64url")}${SEPARATOR}${(nowMs + ttlMs).toString(BASE)}`;
  return `${body}${SEPARATOR}${sign(secret, body)}`;
}

/** The call the ticket was signed for, or null when it is forged, malformed or past its time. */
export function readTicket(secret: string, ticket: string, nowMs: number): string | null {
  const parts = ticket.split(SEPARATOR);
  if (parts.length !== 3) {
    return null;
  }
  const [call, expiry, mac] = parts;
  const expected = Buffer.from(sign(secret, `${call}${SEPARATOR}${expiry}`));
  const given = Buffer.from(mac);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return null;
  }
  const expiresAt = Number.parseInt(expiry, BASE);
  if (!Number.isFinite(expiresAt) || nowMs > expiresAt) {
    return null;
  }
  const callId = Buffer.from(call, "base64url").toString();
  return callId === "" ? null : callId;
}
