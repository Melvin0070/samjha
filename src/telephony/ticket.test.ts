import { describe, expect, it } from "vitest";
import { signTicket, verifyTicket } from "./ticket";

const SECRET = "sk-test-secret";
const NOW = 1_800_000_000_000;
const TTL = 60_000;

describe("stream ticket (R-TEL-6)", () => {
  it("R-TEL-6: a fresh ticket names its call", () => {
    const t = signTicket("call-uuid-1", NOW + TTL, SECRET);
    expect(verifyTicket(t, SECRET, NOW)).toEqual({ ok: true, callId: "call-uuid-1" });
  });

  it("R-TEL-6: an expired ticket is refused", () => {
    const t = signTicket("call-uuid-1", NOW + TTL, SECRET);
    expect(verifyTicket(t, SECRET, NOW + TTL)).toEqual({ ok: false, reason: "expired" });
  });

  it("R-TEL-6: a ticket edited to name another call, or later expiry, is refused", () => {
    const [, exp, sig] = signTicket("call-uuid-1", NOW + TTL, SECRET).split(".");
    const other = Buffer.from("call-uuid-2").toString("base64url");
    expect(verifyTicket(`${other}.${exp}.${sig}`, SECRET, NOW)).toEqual({ ok: false, reason: "bad-signature" });
    const [id] = signTicket("call-uuid-1", NOW + TTL, SECRET).split(".");
    expect(verifyTicket(`${id}.${NOW + TTL * 10}.${sig}`, SECRET, NOW)).toEqual({ ok: false, reason: "bad-signature" });
  });

  it("R-TEL-6: another secret's ticket and garbage are refused", () => {
    expect(verifyTicket(signTicket("c1", NOW + TTL, "sk-test-other"), SECRET, NOW).ok).toBe(false);
    expect(verifyTicket("nonsense", SECRET, NOW)).toEqual({ ok: false, reason: "malformed" });
  });
});
