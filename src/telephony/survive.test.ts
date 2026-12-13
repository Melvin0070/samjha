import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { memoryStore } from "@/app/api/_lib/store";
import { SECOND_LOAN, SEED_LOAN } from "@/core/loan";
import { createSession } from "@/core/session";

const initSession = (id: string, loan: typeof SEED_LOAN, lang: "hi") => createSession(loan, lang, id, "2026-12-13T00:00:00Z").state;
import { CALL_TTL_SEC, callKey, loadCall, saveCall } from "./call-store";
import { callerKey, linkCaller, lookupCaller, maskNumber } from "./caller";
import { answerRung, nextFailedStreams, shouldRedirect, STREAM_BUDGET_MS } from "./reattach";
import { callbackXml, playAndRecordXml, sealOnHangup } from "./fallback-xml";

const FAKE_NUMBER = ["+91", "00000", "12345"].join(" ");
const SECRET = "sk-test-secret";
const MS = 1000;

describe("call store (R-TEL-13)", () => {
  it("saves call and session under call: and loads them back until the TTL", async () => {
    let now = 0;
    const store = memoryStore(() => now);
    const session = initSession("s1", SEED_LOAN, "hi");
    await saveCall(store, "c1", { call: { question: 3 }, session, savedAt: 5 });
    expect(callKey("c1").startsWith("call:")).toBe(true);
    const back = await loadCall<{ question: number }>(store, "c1");
    expect(back?.call.question).toBe(3);
    expect(back?.session.factIndex).toBe(session.factIndex);
    now = CALL_TTL_SEC * MS + 1;
    expect(await loadCall(store, "c1")).toBeNull();
  });
});

describe("caller preload and mask (R-TEL-20)", () => {
  it("masks all but the last two digits", () => {
    expect(maskNumber(FAKE_NUMBER)).toBe("**********45");
    expect(maskNumber("7")).toBe("*");
  });
  it("never writes the number in a key", () => {
    expect(callerKey(FAKE_NUMBER, SECRET)).not.toContain("12345");
    expect(callerKey(FAKE_NUMBER, SECRET)).toBe(callerKey("0000012345", SECRET));
  });
  it("keys the number with the server secret, so a plain hash of a number does not find it", () => {
    const plain = createHash("sha256").update("0000012345").digest("hex");
    expect(callerKey(FAKE_NUMBER, SECRET)).not.toContain(plain);
    expect(callerKey(FAKE_NUMBER, SECRET)).not.toBe(callerKey(FAKE_NUMBER, "sk-test-other"));
  });
  it("finds a linked loan, else the seed loan as a demonstration", async () => {
    const store = memoryStore();
    expect(await lookupCaller(store, FAKE_NUMBER, SECRET)).toMatchObject({ loan: SEED_LOAN, demo: true });
    await linkCaller(store, FAKE_NUMBER, SECOND_LOAN, SECRET);
    const found = await lookupCaller(store, FAKE_NUMBER, SECRET);
    expect(found).toMatchObject({ loan: SECOND_LOAN, demo: false });
    expect(found.masked).not.toContain("12345");
  });
});

describe("re-attach (R-TEL-13, R-TEL-14)", () => {
  it("redirects only at a turn boundary past the budget", () => {
    expect(shouldRedirect(0, STREAM_BUDGET_MS, true)).toBe(true);
    expect(shouldRedirect(0, STREAM_BUDGET_MS, false)).toBe(false);
    expect(shouldRedirect(0, STREAM_BUDGET_MS - 1, true)).toBe(false);
  });
  it("walks stream, play-and-record, callback", () => {
    let failed = nextFailedStreams(0, false);
    expect(answerRung(failed, false)).toBe("stream");
    failed = nextFailedStreams(failed, false);
    expect(answerRung(failed, false)).toBe("play_and_record");
    expect(answerRung(failed, true)).toBe("callback");
    expect(nextFailedStreams(failed, true)).toBe(0);
  });
  it("writes escaped play-and-record and callback XML", () => {
    const xml = playAndRecordXml("https://h/a.mp3?x=1&y=2", "https://h/api/tel/answer");
    expect(xml).toContain("&amp;y=2");
    expect(xml).toContain('<Record action="https://h/api/tel/answer"');
    expect(callbackXml("https://h/cb.mp3")).toContain("<Hangup/>");
  });
});

describe("hang-up (R-TEL-17)", () => {
  it("seals an active check as not finished and keeps its turns", () => {
    const s = initSession("s1", SEED_LOAN, "hi");
    const sealed = sealOnHangup(s);
    expect(sealed.status).toBe("not_finished");
    expect(sealed.ledger).toBe(s.ledger);
  });
  it("leaves a finished check as it is", () => {
    const s = { ...initSession("s1", SEED_LOAN, "hi"), status: "passed" as const };
    expect(sealOnHangup(s).status).toBe("passed");
  });
});
