import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Plivo's V3 webhook signature (R-TEL-6), the same string Plivo's own SDK builds
 * (`validateV3Signature` in plivo-node): the URL; for a POST with parameters, a
 * "?" and each parameter as name then value, sorted by name; then "." and the nonce.
 * HMAC-SHA256 with the auth token, base64. The header may hold several, comma-separated.
 *
 * shortcut: a URL that already carries a query string is refused, because our
 * webhook addresses never have one; port the SDK's query merge if that changes.
 */
export function plivoSignedString(
  method: "GET" | "POST",
  url: string,
  params: Readonly<Record<string, string>>,
  nonce: string,
): string | null {
  if (url.includes("?")) return null;
  const names = Object.keys(params).sort();
  let base = url;
  if (method === "POST" && names.length > 0) {
    base += "?";
    for (const name of names) base += name + params[name];
  }
  return `${base}.${nonce}`;
}

export function plivoSignature(authToken: string, signed: string): string {
  return createHmac("sha256", authToken).update(signed, "utf8").digest("base64");
}

export interface SignedRequest {
  method: "GET" | "POST";
  url: string;
  params: Readonly<Record<string, string>>;
  signatureHeader: string | null;
  nonce: string | null;
}

export function verifyPlivoSignature(req: SignedRequest, authToken: string): boolean {
  if (!authToken || !req.signatureHeader || !req.nonce) return false;
  const signed = plivoSignedString(req.method, req.url, req.params, req.nonce);
  if (signed === null) return false;
  const expected = Buffer.from(plivoSignature(authToken, signed));
  for (const candidate of req.signatureHeader.split(",")) {
    const got = Buffer.from(candidate.trim());
    if (got.length === expected.length && timingSafeEqual(got, expected)) return true;
  }
  return false;
}
