import { createHash } from "node:crypto";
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
  const body: Json = {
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
