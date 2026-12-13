import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { memoryStore, resetStoreForTests } from "@/app/api/_lib/store";
import { checkFacts } from "@/core/check-facts";
import { BANK_LOAN, GOLD_LOAN } from "@/core/loan";
import { lineTextFor } from "@/core/script";
import type { FactId, Loan } from "@/core/types";
import { resetConfigForTests } from "@/lib/config";
import { signState } from "@/lib/token";
import type { CallLog } from "./call";
import { signingClip } from "./clips";
import type { PlivoRequest } from "./outbound";
import { callPlan, linkCall, placeCall } from "./place";
import type { CallerMove } from "./sim";
import { signingTermAnswers } from "./sim-signing";

let simulateCall: typeof import("./sim").simulateCall;

beforeAll(async () => {
  vi.stubEnv("MOCK", "1");
  vi.stubEnv("SESSION_SECRET", "sk-test");
  resetConfigForTests();
  vi.resetModules();
  ({ simulateCall } = await import("./sim"));
});

// Every simulated call names its session "sim-1"; each release starts from an empty store.
beforeEach(() => {
  resetStoreForTests();
});

afterAll(() => {
  vi.unstubAllEnvs();
  resetConfigForTests();
});

/** Her right answers in Hindi, by fact, for the two monthly loans that carry clauses. */
const RIGHT: Record<string, Partial<Record<FactId, string>>> = {
  [GOLD_LOAN.id]: {
    cash_in_hand: "हाथ में उनचास हज़ार दो सौ रुपये मिलेंगे",
    instalment: "हर महीने छियालीस सौ रुपये, दस तारीख को",
    weeks: "बारह महीने तक भरना है",
    total: "कुल पचपन हज़ार दो सौ लौटाने हैं",
    insurance: "मैं न रहूँ तो लोन माफ़ हो जाएगा",
    penalty: "किस्त छूटी तो हर महीने सौ रुपये जुर्माना",
    can_lose: "किस्त नहीं भरी तो मेरे गहने नीलाम हो जाएँगे",
  },
  [BANK_LOAN.id]: {
    cash_in_hand: "हाथ में सत्तानवे हज़ार रुपये मिलेंगे",
    instalment: "हर महीने बानवे सौ रुपये, पाँच तारीख को",
    weeks: "बारह महीने तक भरना है",
    total: "कुल एक लाख दस हज़ार चार सौ लौटाने हैं",
    insurance: "मैं न रहूँ तो लोन माफ़ हो जाएगा",
    penalty: "किस्त छूटी तो हर महीने दो सौ रुपये जुर्माना",
    can_change: "ब्याज बढ़ सकता है तो किस्त भी बढ़ेगी",
    others_owe: "मैं नहीं भरूँगी तो रमेश जी को भरना पड़ेगा",
  },
};

const rightAnswers = (loan: Loan): CallerMove[] =>
  checkFacts(loan).map((fact) => ({ do: "answer", text: RIGHT[loan.id]?.[fact] ?? "" }));
const said = (log: CallLog[]) => log.filter((e): e is Extract<CallLog, { type: "said" }> => e.type === "said");

async function release(session: unknown) {
  const { POST } = await import("@/app/api/release/route");
  const response = await POST(new Request("http://localhost/api/release", {
    method: "POST",
    body: JSON.stringify({ token: signState(session as Parameters<typeof signState>[0]), status: "passed", demo: false }),
  }));
  return response.json() as Promise<{ released: boolean; reason: string }>;
}

describe("R-TEL-35 a call runs the loan it was asked for", () => {
  for (const loan of [GOLD_LOAN, BANK_LOAN]) {
    it(`R-TEL-35: a Hindi call on ${loan.id} asks checkFacts in order with the clause clips, and its record releases`, async () => {
      const out = await simulateCall({ lang: "hi", moves: rightAnswers(loan), plan: { loanId: loan.id }, callId: `sim-${loan.id}` });
      const session = out.record?.session;
      expect(out.record?.outcome).toBe("passed");
      expect(session?.loan.id).toBe(loan.id);
      expect(session?.facts.map((f) => f.factId)).toEqual(checkFacts(loan));
      expect(session?.facts.every((f) => f.status === "passed")).toBe(true);

      const lines = said(out.log).flatMap((entry) => entry.lines);
      const clauses = (loan.clauses ?? []).map((c) => c.factId);
      for (const fact of clauses) {
        expect(lines).toContain(`explain.${fact}`);
        // The clause lines are spoken from the #91 phone clips, by the hash of their exact words.
        expect(signingClip("hi", lineTextFor("hi", `explain.${fact}`, loan))).not.toBeNull();
        expect(signingClip("hi", lineTextFor("hi", `ask.${fact}`, loan))).not.toBeNull();
      }
      const asked = lines.filter((line) => line.startsWith("explain.")).map((line) => line.slice("explain.".length));
      expect(asked).toEqual(checkFacts(loan));

      // The release rule of R-REL-2: every required fact passed, in the loan's order.
      expect(await release(session)).toMatchObject({ released: true });
    });
  }

  for (const loan of [GOLD_LOAN, BANK_LOAN]) {
    it(`R-TEL-35: a Hindi signing call on ${loan.id} answers the understanding questions with its own figures and releases`, async () => {
      const moves: CallerMove[] = [...signingTermAnswers("hi", loan), { do: "answer", text: "हाँ, मैंने बीमा चुना था।" }];
      const out = await simulateCall({ lang: "hi", moves, plan: { flow: "signing", loanId: loan.id }, callId: `sim-sign-${loan.id}` });
      const session = out.record?.session;
      expect(out.record?.outcome).toBe("passed");
      expect(session?.facts.map((f) => f.factId)).toEqual(checkFacts(loan));
      expect(session?.signing?.insurance).toBe("chosen");
      // Every line was a recorded clip: none fell back to the live voice or was left out.
      expect(said(out.log).filter((entry) => entry.fallback)).toEqual([]);
      // R-TEL-35: the call opens on the bound loan, so release finds its payout account.
      expect(session?.loan.payoutAccount).toBeTruthy();
      expect(await release(session)).toMatchObject({ released: true });
    });
  }

  it("R-TEL-35: a call asked for a loan that does not exist says nothing and ends", async () => {
    const out = await simulateCall({ lang: "hi", moves: [], plan: { loanId: "loan-nobody-999" } });
    expect(said(out.log)).toHaveLength(0);
    expect(out.record?.endReason).toBe("no_answer_possible");
  });

  it("R-TEL-35: the loan the officer's session is on travels with the call request to the call", async () => {
    const store = memoryStore(() => Date.parse("2026-12-13T04:00:00.000Z"));
    const sent: PlivoRequest[] = [];
    const placed = await placeCall({
      store,
      nowMs: () => Date.parse("2026-12-13T04:00:00.000Z"),
      newRef: () => "ref-loan-0001",
      publicUrl: "https://tel.example",
      carrier: { authId: "MA-test", authToken: "sk-test", from: `+9180${"1".repeat(8)}` },
      demoPhone: `+91${"7".repeat(8)}12`,
      send: (request) => {
        sent.push(request);
        return Promise.resolve(true);
      },
    }, { sessionId: "session-loan-1", lang: "hi", ledgerHead: "ab".repeat(32), flow: "signing", loanId: BANK_LOAN.id });
    expect(placed).toEqual({ ok: true, ref: "ref-loan-0001" });
    expect(await linkCall(store, "ref-loan-0001", "call-loan-1")).toBe(true);
    expect(await callPlan(store, "call-loan-1", "ref-loan-0001")).toEqual({ flow: "signing", loanId: BANK_LOAN.id });
  });
});
