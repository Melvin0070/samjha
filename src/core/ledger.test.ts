import { describe, expect, it } from "vitest";
import { appendTurn, GENESIS_HASH, ledgerHead, sealLedger, verifyLedger, verifySeal } from "./ledger";
import type { Turn } from "./types";

const HEX_SHA256_RE = /^[0-9a-f]{64}$/;

function sample(): Turn[] {
  let ledger: Turn[] = [];
  const texts = ["प्रणाम", "आठ सौ सत्तर, मंगल के", "बिल्कुल सही।"];
  for (const [i, textOrig] of texts.entries()) {
    ledger = appendTurn(ledger, {
      ts: `2026-01-01T00:00:0${i}.000Z`,
      speaker: i === 1 ? "borrower" : "samjha",
      lang: "bho",
      factId: i === 0 ? null : "instalment",
      textOrig,
      textEn: "",
      verdict: i === 1 ? "pass" : null,
    });
  }
  return ledger;
}

describe("R-REC-1 hash chain", () => {
  it("R-REC-1: chains seq, prevHash and SHA-256 hashes from genesis", () => {
    const ledger = sample();
    expect(ledger.map((t) => t.seq)).toEqual([0, 1, 2]);
    expect(ledger[0]?.prevHash).toBe(GENESIS_HASH);
    expect(ledger[1]?.prevHash).toBe(ledger[0]?.hash);
    for (const t of ledger) {
      expect(t.hash).toMatch(HEX_SHA256_RE);
    }
    expect(ledgerHead(ledger)).toBe(ledger[2]?.hash);
    expect(ledgerHead([])).toBe(GENESIS_HASH);
  });

  it("R-REC-1: appendTurn returns a new array and leaves the input alone", () => {
    const ledger = sample();
    const before = JSON.stringify(ledger);
    const next = appendTurn(ledger, {
      ts: "x",
      speaker: "system",
      lang: "bho",
      factId: null,
      textOrig: "",
      textEn: "",
      verdict: null,
    });
    expect(next).not.toBe(ledger);
    expect(next).toHaveLength(ledger.length + 1);
    expect(JSON.stringify(ledger)).toBe(before);
  });

  it("R-REC-1: hashing does not depend on property order", () => {
    const ledger = sample();
    const reordered = ledger.map((t) => Object.fromEntries(Object.entries(t).reverse()) as unknown as Turn);
    expect(verifyLedger(reordered)).toBe(true);
  });
});

describe("R-REC-2 tamper detection", () => {
  it("R-REC-2: an untouched ledger verifies", () => {
    expect(verifyLedger(sample())).toBe(true);
    expect(verifyLedger([])).toBe(true);
  });

  it("R-REC-2: changing a turn's text is detected", () => {
    const ledger = sample();
    const tampered = ledger.map((t, i) => (i === 1 ? { ...t, textOrig: "आठ सौ" } : t));
    expect(verifyLedger(tampered)).toBe(false);
  });

  it("R-REC-2: changing a verdict is detected", () => {
    const ledger = sample();
    const tampered = ledger.map((t, i) => (i === 1 ? { ...t, verdict: "fail" as const } : t));
    expect(verifyLedger(tampered)).toBe(false);
  });

  it("R-REC-2: recomputing one hash still breaks the chain", () => {
    const ledger = sample();
    const forged = appendTurn(ledger.slice(0, 1), { ...ledger[1], textOrig: "आठ सौ" } as Turn);
    const tampered = [...forged, ...ledger.slice(2)];
    expect(verifyLedger(tampered)).toBe(false);
  });

  it("R-REC-2: removing a turn is detected", () => {
    const ledger = sample();
    expect(verifyLedger([ledger[0], ledger[2]] as Turn[])).toBe(false);
  });

  it("R-REC-2: reordering turns is detected", () => {
    const ledger = sample();
    expect(verifyLedger([ledger[1], ledger[0], ledger[2]] as Turn[])).toBe(false);
  });
});

describe("R-REC-2 keyed seal", () => {
  it("R-REC-2: a re-chained ledger with a turn removed fails the seal", () => {
    const ledger = sample();
    const seal = sealLedger(ledger, "k");
    expect(verifySeal(ledger, "k", seal)).toBe(true);
    let rechained: Turn[] = [];
    for (const t of [ledger[0], ledger[2]] as Turn[]) {
      rechained = appendTurn(rechained, t);
    }
    expect(verifyLedger(rechained)).toBe(true);
    expect(verifySeal(rechained, "k", seal)).toBe(false);
    expect(verifySeal(ledger, "other", seal)).toBe(false);
    expect(verifySeal(ledger, "k", "zz")).toBe(false);
  });
});
