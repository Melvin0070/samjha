import { describe, expect, it } from "vitest";
import { memoryStore } from "@/app/api/_lib/store";
import { SECOND_LOAN, SEED_LOAN } from "@/core/loan";
import { createSession } from "@/core/session";
import { createCall } from "@/telephony/call-flow";
import { loadCall, saveCall } from "@/telephony/call-store";
import { linkCaller } from "@/telephony/caller";
import { verifyTicket } from "@/telephony/ticket";
import { DEMO_NOTICE_HI, DISCLOSURE_HI } from "@/telephony/xml";
import { answerCall, callbackKey, readMeta, saveTurn, sealCall, startingState, streamOpened } from "./call-life";

const SECRET = "sk-test-secret";
const ORIGIN = "https://samjha.example";
const NOW = 1_800_000_000_000;
const FAKE_NUMBER = ["+91", "00000", "12345"].join(" ");
const STREAM_PATH = /\/api\/tel\/stream\/([^<]+)<\/Stream>/;
const input = (callId = "c1") => ({ callId, from: FAKE_NUMBER, origin: ORIGIN, secret: SECRET, nowMs: NOW });
const opening = () => createCall(createSession(SEED_LOAN, "hi", "s1", "2026-12-13T00:00:00Z"));

describe("answer route's ladder (R-TEL-13, R-TEL-14, R-TEL-20)", () => {
  it("R-TEL-20: a number on no loan hears the demonstration notice; a linked one does not, and gets her loan", async () => {
    const store = memoryStore();
    const demo = await answerCall(store, input("c1"));
    expect(demo).toContain(DEMO_NOTICE_HI);
    expect((await readMeta(store, "c1"))?.loan).toEqual(SEED_LOAN);
    await linkCaller(store, FAKE_NUMBER, SECOND_LOAN, SECRET);
    const known = await answerCall(store, input("c2"));
    expect(known).not.toContain(DEMO_NOTICE_HI);
    expect((await readMeta(store, "c2"))?.loan).toEqual(SECOND_LOAN);
    expect(JSON.stringify(await readMeta(store, "c2"))).not.toContain("12345");
    expect((await startingState(store, "c2", "2026-12-13T00:00:00Z")).session.loan).toEqual(SECOND_LOAN);
  });

  it("R-TEL-13: a stream that opened and dropped gets a fresh stream with a new ticket", async () => {
    const store = memoryStore();
    await answerCall(store, input());
    await streamOpened(store, "c1");
    const again = await answerCall(store, input());
    const ticket = decodeURIComponent(STREAM_PATH.exec(again)?.[1] ?? "");
    expect(verifyTicket(ticket, SECRET, NOW)).toEqual({ ok: true, callId: "c1" });
  });

  it("R-TEL-16: the disclosure and demonstration notice are said on the call's first stream only, not on a re-attach", async () => {
    const store = memoryStore();
    const first = await answerCall(store, input());
    expect(first).toContain(DISCLOSURE_HI);
    expect(first.indexOf(DISCLOSURE_HI)).toBeLessThan(first.indexOf(DEMO_NOTICE_HI));
    await streamOpened(store, "c1");
    const again = await answerCall(store, input());
    expect(again).toContain("<Stream");
    expect(again).not.toContain("<Speak");
  });

  it("R-TEL-14: two streams that never open fall to play-and-record, then to a recorded callback promise", async () => {
    const store = memoryStore();
    expect(await answerCall(store, input())).toContain("<Stream");
    expect(await answerCall(store, input())).toContain("<Stream");
    const record = await answerCall(store, input());
    expect(record).toContain("<Record");
    expect(record).toContain("/audio/hi/ask.");
    const callback = await answerCall(store, input());
    expect(callback).toContain("branch_review");
    expect(callback).toContain("<Hangup/>");
    const request = JSON.parse((await store.get(callbackKey("c1"))) ?? "{}");
    expect(request).toMatchObject({ reason: "streams_failed" });
    expect(JSON.stringify(request)).not.toContain("12345");
    expect(await answerCall(store, input())).toContain("<Hangup/>");
  });

  it("R-TEL-17: a turn saved after the seal does not undo it", async () => {
    const store = memoryStore();
    const state = opening();
    await saveCall(store, "c1", { call: state, session: state.session, savedAt: NOW });
    await sealCall(store, "c1", NOW + 1);
    await saveTurn(store, "c1", { ...state, phase: "closing", endReason: "person" }, NOW + 2);
    expect((await loadCall(store, "c1"))?.session.status).toBe("not_finished");
  });
});

describe("turns saved and resumed (R-TEL-13)", () => {
  it("R-TEL-13: a new stream resumes at the saved question, replaying that turn's lines", async () => {
    const store = memoryStore();
    const state = { ...opening(), phase: "listening" as const, seq: 7, saying: [{ kind: "fixed" as const, lineId: "ask.weeks" }] };
    await saveTurn(store, "c1", state, NOW);
    const resumed = await startingState(store, "c1", "2026-12-13T00:00:00Z");
    expect(resumed.phase).toBe("idle");
    expect(resumed.saying).toEqual(state.saying);
    expect(resumed.seq).toBe(7);
  });

  it("R-TEL-13: a socket that closes does not overwrite the last turn, since a drop looks the same", async () => {
    const store = memoryStore();
    const state = { ...opening(), phase: "listening" as const };
    await saveTurn(store, "c1", state, NOW);
    await saveTurn(store, "c1", { ...state, phase: "ended", endReason: "hangup" }, NOW + 1);
    expect((await loadCall(store, "c1"))?.savedAt).toBe(NOW);
  });
});

describe("hang-up (R-TEL-17)", () => {
  it("R-TEL-17: seals the record as not finished and the call is never started again", async () => {
    const store = memoryStore();
    const state = opening();
    await saveCall(store, "c1", { call: state, session: state.session, savedAt: NOW });
    const sealed = await sealCall(store, "c1", NOW + 1);
    expect(sealed?.session.status).toBe("not_finished");
    expect((await loadCall(store, "c1"))?.session.status).toBe("not_finished");
    expect(await answerCall(store, input())).toContain("<Hangup/>");
  });

  it("R-TEL-17: a turn saved after the seal does not undo it", async () => {
    const store = memoryStore();
    const state = opening();
    await saveCall(store, "c1", { call: state, session: state.session, savedAt: NOW });
    await sealCall(store, "c1", NOW + 1);
    await saveTurn(store, "c1", { ...state, phase: "closing", endReason: "person" }, NOW + 2);
    expect((await loadCall(store, "c1"))?.session.status).toBe("not_finished");
  });
});
