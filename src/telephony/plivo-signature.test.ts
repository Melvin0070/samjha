import { describe, expect, it } from "vitest";
import { plivoSignedString, verifyPlivoSignature } from "./plivo-signature";

// Vectors produced by Plivo's own SDK (plivo-node 4.79.0, validateV3Signature), which returned true for each.
const TOKEN = "sk-test-token";
const NONCE = "12345";
const URL = "https://samjha.example/api/tel/answer";
const PARAMS = { CallUUID: "abc-1", From: "910000", Direction: "inbound", CallStatus: "ringing" };
const POST_SIG = "wgFBcHqlGohaJ5RGanbXpwwwnt/afwE0Wv4lfl4crWI=";
const BARE_SIG = "5btcugfoDsnCUfzlk4Gyauk6urk0IKAunYK4uMK2/qY=";

function req(over: Partial<Parameters<typeof verifyPlivoSignature>[0]> = {}) {
  return { method: "POST" as const, url: URL, params: PARAMS, signatureHeader: POST_SIG, nonce: NONCE, ...over };
}

describe("Plivo V3 signature (R-TEL-6)", () => {
  it("R-TEL-6: builds the SDK's string: URL, '?', sorted name+value, '.', nonce", () => {
    expect(plivoSignedString("POST", URL, PARAMS, NONCE)).toBe(
      `${URL}?CallStatusringingCallUUIDabc-1DirectioninboundFrom910000.${NONCE}`,
    );
  });

  it("R-TEL-6: accepts the SDK's signature on a POST with parameters", () => {
    expect(verifyPlivoSignature(req(), TOKEN)).toBe(true);
  });

  it("R-TEL-6: accepts a GET and a POST with no parameters, signed over the bare URL", () => {
    expect(verifyPlivoSignature(req({ method: "GET", params: {}, signatureHeader: BARE_SIG }), TOKEN)).toBe(true);
    expect(verifyPlivoSignature(req({ params: {}, signatureHeader: BARE_SIG }), TOKEN)).toBe(true);
  });

  it("R-TEL-6: accepts when any of several comma-separated signatures matches", () => {
    expect(verifyPlivoSignature(req({ signatureHeader: `bogus=,${POST_SIG}` }), TOKEN)).toBe(true);
  });

  it("R-TEL-6: refuses a changed parameter, another token, another nonce, or missing headers", () => {
    expect(verifyPlivoSignature(req({ params: { ...PARAMS, From: "910001" } }), TOKEN)).toBe(false);
    expect(verifyPlivoSignature(req(), "sk-test-other")).toBe(false);
    expect(verifyPlivoSignature(req({ nonce: "12346" }), TOKEN)).toBe(false);
    expect(verifyPlivoSignature(req({ signatureHeader: null }), TOKEN)).toBe(false);
    expect(verifyPlivoSignature(req({ nonce: null }), TOKEN)).toBe(false);
    expect(verifyPlivoSignature(req(), "")).toBe(false);
  });
});
