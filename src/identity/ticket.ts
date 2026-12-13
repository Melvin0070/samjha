import { createHmac, timingSafeEqual } from "node:crypto";
import type { IdentityOutcome } from "@/core/types";
import { getConfig } from "@/lib/config";
import type { Challenge } from "./liveness";

const MAX_TICKET_CHARS = 1_000;
const MAX_USED = 5_000;
const used = new Set<string>();

function mac(tag: string, payload: string): Buffer {
  return createHmac("sha256", getConfig().sessionSecret).update(`${tag}:${payload}`).digest();
}

function seal(tag: string, value: unknown): string {
  const payload = Buffer.from(JSON.stringify(value), "utf8").toString("base64url");
  return `${payload}.${mac(tag, payload).toString("base64url")}`;
}

function open(tag: string, ticket: unknown): unknown {
  if (typeof ticket !== "string" || ticket.length > MAX_TICKET_CHARS) return null;
  const [payload, sig, extra] = ticket.split(".");
  if (!payload || !sig || extra !== undefined) return null;
  const given = Buffer.from(sig, "base64url");
  const expected = mac(tag, payload);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    return JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  } catch {
    return null;
  }
}

export function signChallenge(challenge: Challenge): string {
  return seal("identity", challenge);
}

/** The challenge this server drew, or null when forged or garbled (R-ID-16). */
export function openTicket(ticket: unknown): Challenge | null {
  return open("identity", ticket) as Challenge | null;
}

/** The server's own verdict, signed so the session route can trust it (R-ID-18). */
export function signResult(result: IdentityOutcome): string {
  return seal("identity-result", result);
}

export function openResult(signed: unknown): IdentityOutcome | null {
  return open("identity-result", signed) as IdentityOutcome | null;
}

/**
 * True the first time a challenge is spent. shortcut: one process's memory, so a
 * replay across two server instances is not caught. Move to the shared store for more than one.
 */
export function spend(id: string): boolean {
  if (used.has(id)) return false;
  if (used.size >= MAX_USED) used.delete(used.values().next().value as string);
  used.add(id);
  return true;
}
