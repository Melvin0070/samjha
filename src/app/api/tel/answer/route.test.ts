import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetConfigForTests } from "@/lib/config";
import { plivoSignature, plivoSignedString } from "@/telephony/plivo-signature";
import { verifyTicket } from "@/telephony/ticket";
import { POST as hangup } from "../hangup/route";
import { POST as answer } from "./route";

const TOKEN = "sk-test-token";
const ORIGIN = "https://samjha.example";
const SECRET = "sk-test-session-secret";
const NONCE = "n-1";
const STREAM_PATH = /\/api\/tel\/stream\/([^<]+)<\/Stream>/;

function webhook(path: string, params: Record<string, string>, token = TOKEN): Request {
  const signed = plivoSignedString("POST", `${ORIGIN}${path}`, params, NONCE) ?? "";
  return new Request(`http://localhost:3000${path}`, {
    method: "POST",
    headers: { "x-plivo-signature-v3": plivoSignature(token, signed), "x-plivo-signature-v3-nonce": NONCE },
    body: new URLSearchParams(params),
  });
}

describe("carrier webhooks (R-TEL-6, R-TEL-16)", () => {
  beforeEach(() => {
    vi.stubEnv("PLIVO_AUTH_TOKEN", TOKEN);
    vi.stubEnv("PUBLIC_BASE_URL", ORIGIN);
    vi.stubEnv("SESSION_SECRET", SECRET);
    vi.stubEnv("MOCK", "");
    resetConfigForTests();
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    resetConfigForTests();
  });

  it("R-TEL-6, R-TEL-16: a signed answer gets XML that speaks the disclosure, then streams with a ticket for this call", async () => {
    const res = await answer(webhook("/api/tel/answer", { CallUUID: "call-1", Direction: "inbound" }));
    expect(res.status).toBe(200);
    const xml = await res.text();
    expect(xml).toContain("<Speak");
    const ticket = decodeURIComponent(STREAM_PATH.exec(xml)?.[1] ?? "");
    expect(verifyTicket(ticket, SECRET, Date.now())).toEqual({ ok: true, callId: "call-1" });
  });

  it("R-TEL-6: a forged or unsigned answer is refused and says nothing", async () => {
    const forged = await answer(webhook("/api/tel/answer", { CallUUID: "call-1" }, "sk-test-wrong"));
    expect(forged.status).toBe(403);
    expect(await forged.text()).not.toContain("<Response>");
    const unsigned = await answer(new Request(`${ORIGIN}/api/tel/answer`, { method: "POST", body: new URLSearchParams({ CallUUID: "c" }) }));
    expect(unsigned.status).toBe(403);
  });

  it("R-TEL-6: hang-up is accepted only when signed", async () => {
    expect((await hangup(webhook("/api/tel/hangup", { CallUUID: "call-1" }))).status).toBe(204);
    expect((await hangup(webhook("/api/tel/hangup", { CallUUID: "call-1" }, "sk-test-wrong"))).status).toBe(403);
  });

  it("R-TEL-6: with no carrier key the phone layer says key not set", async () => {
    vi.stubEnv("PLIVO_AUTH_TOKEN", "");
    resetConfigForTests();
    const res = await answer(webhook("/api/tel/answer", { CallUUID: "call-1" }));
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "key not set", layer: "carrier" });
  });
});
