import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import type { Turn } from "./types";

export const GENESIS_HASH = "0".repeat(64);

type Json = string | number | boolean | null | Json[] | { [key: string]: Json };

/** Key-sorted JSON so the hash does not depend on property order. */
function canonical(value: Json): string {
  if (Array.isArray(value)) {
    return `[${value.map(canonical).join(",")}]`;
  }
  if (value !== null && typeof value === "object") {
    const keys = Object.keys(value).sort();
    return `{${keys.map((k) => `${JSON.stringify(k)}:${canonical(value[k] ?? null)}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

function hashTurn(t: Omit<Turn, "hash">): string {
  const body: { [key: string]: Json } = {
    seq: t.seq,
    ts: t.ts,
    speaker: t.speaker,
    lang: t.lang,
    factId: t.factId,
    textOrig: t.textOrig,
    textEn: t.textEn,
    verdict: t.verdict,
    prevHash: t.prevHash,
  };
  // Hashed only when present so ledgers written before dual recognition still verify.
  if (t.channel) {
    body.channel = t.channel;
  }
  if (t.sources) {
    body.sources = t.sources.map((s) => ({ provider: s.provider, text: s.text }));
  }
  return createHash("sha256").update(canonical(body)).digest("hex");
}

export function ledgerHead(ledger: Turn[]): string {
  return ledger.at(-1)?.hash ?? GENESIS_HASH;
}

export function appendTurn(ledger: Turn[], t: Omit<Turn, "seq" | "prevHash" | "hash">): Turn[] {
  const unsigned: Omit<Turn, "hash"> = { ...t, seq: ledger.length, prevHash: ledgerHead(ledger) };
  return [...ledger, { ...unsigned, hash: hashTurn(unsigned) }];
}

/** R-REC-2: any edit, removal or reordering breaks the seq, the chain or a hash. */
export function verifyLedger(ledger: Turn[]): boolean {
  let prev = GENESIS_HASH;
  for (const [i, turn] of ledger.entries()) {
    const { hash, ...rest } = turn;
    if (turn.seq !== i || turn.prevHash !== prev || hashTurn(rest) !== hash) {
      return false;
    }
    prev = hash;
  }
  return true;
}

/**
 * A plain hash chain can be rebuilt after deleting a turn; an HMAC over the head
 * with a server-held key cannot. The key stays in the API layer.
 */
export function sealLedger(ledger: Turn[], key: string): string {
  return createHmac("sha256", key).update(ledgerHead(ledger)).digest("hex");
}

export function verifySeal(ledger: Turn[], key: string, seal: string): boolean {
  if (!verifyLedger(ledger)) {
    return false;
  }
  const expected = Buffer.from(sealLedger(ledger, key), "hex");
  const given = Buffer.from(seal, "hex");
  return given.length === expected.length && timingSafeEqual(given, expected);
}
