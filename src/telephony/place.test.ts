import { describe, expect, it } from "vitest";
import { memoryStore } from "@/app/api/_lib/store";
import { sampleId } from "@/core/samples";
import { FACT_ORDER } from "@/core/types";
import type { PlivoRequest } from "./outbound";
import { callView, linkCall, MAX_CALLS_PER_DAY, MAX_CALLS_PER_SESSION, placeCall, savedAsk, type PlaceDeps } from "./place";
import { simulateCall } from "./sim";

// Made-up numbers in the shape of Indian ones; nobody's phone.
const DEMO = `+91${"7".repeat(8)}12`;
const DEMO_DIGITS = DEMO.replace("+", "");
const FROM = `+9180${"1".repeat(8)}`;
const HEAD = "ab".repeat(32);
const START_MS = Date.parse("2026-12-13T04:00:00.000Z");
const WHOLE_CALL_TIMEOUT_MS = 30_000;

function setup(over: Partial<PlaceDeps> = {}) {
  const sent: PlivoRequest[] = [];
  let refs = 0;
  let nowMs = START_MS;
  const deps: PlaceDeps = {
    store: memoryStore(() => nowMs),
    nowMs: () => nowMs,
    newRef: () => `ref-00000${(refs += 1)}`,
    publicUrl: "https://tel.example",
    carrier: { authId: "MA-test", authToken: "sk-test", from: FROM },
    demoPhone: DEMO,
    send: (request) => {
      sent.push(request);
      return Promise.resolve(true);
    },
    ...over,
  };
  return { deps, sent, later: (ms: number) => (nowMs += ms), now: () => nowMs };
}

const ask = (sessionId = "session-1") => ({ sessionId, lang: "hi" as const, ledgerHead: HEAD });

describe("a call asked for in the app", () => {
  it("R-TEL-15: rings the demonstration phone for a session and keeps proof, with the number only in the carrier's request body", async () => {
    const { deps, sent } = setup();
    const placed = await placeCall(deps, ask());
    expect(placed).toEqual({ ok: true, ref: "ref-000001" });
    expect(sent).toHaveLength(1);
    const body = JSON.parse(sent[0].init.body) as Record<string, string>;
    expect(body.to).toBe(DEMO_DIGITS);
    expect(body.answer_url).toBe("https://tel.example/tel/answer/hi/ref-000001");
    expect(`${sent[0].url}${body.answer_url}${body.hangup_url}`).not.toContain(DEMO_DIGITS);
    const proof = await savedAsk(deps.store, "ref-000001");
    expect(proof).toMatchObject({ sessionId: "session-1", lang: "hi", ledgerHead: HEAD, askedAt: "2026-12-13T04:00:00.000Z", sent: true });
    expect(JSON.stringify(proof)).not.toContain(DEMO_DIGITS);
  });

  it("R-TEL-15: a session may ask a set number of times, and a day holds a set number of calls", async () => {
    const { deps, sent } = setup();
    for (let n = 0; n < MAX_CALLS_PER_SESSION; n += 1) {
      expect((await placeCall(deps, ask())).ok).toBe(true);
    }
    expect(await placeCall(deps, ask())).toMatchObject({ ok: false, status: 429 });
    expect(sent).toHaveLength(MAX_CALLS_PER_SESSION);
    for (let n = sent.length; n < MAX_CALLS_PER_DAY; n += 1) {
      await placeCall(deps, ask(`session-other-${n}`));
    }
    expect(await placeCall(deps, ask("session-late"))).toMatchObject({ ok: false, status: 429, error: "no more calls today" });
    expect(sent).toHaveLength(MAX_CALLS_PER_DAY);
  });

  it("R-TEL-15: with no carrier key nothing is sent and nothing is kept; a refusal by the carrier is kept as proof", async () => {
    const keyless = setup({ carrier: null });
    expect(await placeCall(keyless.deps, ask())).toEqual({ ok: false, status: 503, error: "key not set" });
    expect(keyless.sent).toHaveLength(0);
    const refusing = setup({ send: () => Promise.resolve(false) });
    expect(await placeCall(refusing.deps, ask())).toMatchObject({ ok: false, status: 502 });
    expect(await savedAsk(refusing.deps.store, "ref-000001")).toMatchObject({ sent: false });
    expect(await placeCall(setup().deps, { ...ask(), sessionId: "no" })).toMatchObject({ ok: false, status: 400 });
  });

  it("R-TEL-19: the officer's view follows the call from ringing to each graded turn to the outcome, and holds no number and none of her words", async () => {
    const { deps, now } = setup();
    const placed = await placeCall(deps, ask());
    const ref = placed.ok ? placed.ref : "";
    expect(await callView(deps.store, ref, now())).toMatchObject({ state: "ringing", turns: [] });
    expect(await linkCall(deps.store, ref, "call-a")).toBe(true);
    // A second call cannot take over a request that was already answered.
    expect(await linkCall(deps.store, ref, "call-b")).toBe(false);
    const wrong = { do: "answer" as const, sample: sampleId(FACT_ORDER[0], "hi", "wrong") };
    await simulateCall({ lang: "hi", store: deps.store, callId: "call-a", moves: [wrong, { do: "hangup", afterMs: 500 }] });
    const during = await callView(deps.store, ref, now());
    expect(during).toMatchObject({ state: "not_finished", endReason: "hung_up", factIndex: 0 });
    expect(during?.turns).toEqual([{ seq: expect.any(Number) as number, factId: FACT_ORDER[0], verdict: "fail" }]);
    expect(JSON.stringify(during)).not.toContain(DEMO_DIGITS);
    expect(Object.keys(during?.turns[0] ?? {})).toEqual(["seq", "factId", "verdict"]);
  }, WHOLE_CALL_TIMEOUT_MS);

  it("R-TEL-19: a call nobody answers stops saying it is ringing, and a reference nobody was given shows nothing", async () => {
    const { deps, later, now } = setup();
    const placed = await placeCall(deps, ask());
    const ref = placed.ok ? placed.ref : "";
    later(80_000);
    expect(await callView(deps.store, ref, now())).toMatchObject({ state: "no_answer" });
    expect(await callView(deps.store, "ref-unknown", now())).toBeNull();
    expect(await linkCall(deps.store, "ref-unknown", "call-z")).toBe(false);
  });
});
