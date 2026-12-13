// Plivo's V3 signature, as its own SDK builds it (plivo-python,
// plivo/utils/signature_v3.py). The same check covers a webhook and the audio
// stream's upgrade request. Pure: the token is handed in.

import { createHmac, timingSafeEqual } from "node:crypto";

export type SignedMethod = "GET" | "POST";

export interface Signed {
  method: SignedMethod;
  /** The address Plivo called, as Plivo knows it: the public one, not the one behind a proxy. */
  url: string;
  /** The POST form. Empty for a GET and for the stream's upgrade. */
  params: Readonly<Record<string, string>>;
  nonce: string;
  /** The header's value; several signatures are separated by commas. */
  signature: string;
}

const ORIGIN = /^[a-z][a-z0-9+.-]*:\/\/[^/?#]+/i;

const byName = (a: string, b: string): number => {
  if (a < b) {
    return -1;
  }
  return a > b ? 1 : 0;
};

function sortedQuery(url: URL): string {
  const first = new Map<string, string>();
  for (const [name, value] of url.searchParams) {
    // Plivo signs only the first value of a repeated name.
    if (!first.has(name)) {
      first.set(name, value);
    }
  }
  return [...first.keys()]
    .sort(byName)
    .map((name) => `${name}=${first.get(name)}`)
    .join("&");
}

function sortedForm(params: Readonly<Record<string, string>>): string {
  return Object.keys(params)
    .sort(byName)
    .map((name) => `${name}${params[name]}`)
    .join("");
}

/** The string Plivo signed, without the nonce. */
export function signedBase(method: SignedMethod, address: string, params: Readonly<Record<string, string>>): string {
  const url = new URL(address);
  const query = sortedQuery(url);
  const hasForm = method === "POST" && Object.keys(params).length > 0;
  // The authority as it was written: Plivo signs an explicit ":443" that URL would drop.
  const origin = ORIGIN.exec(address)?.[0] ?? `${url.protocol}//${url.host}`;
  let base = `${origin}${decodeURIComponent(url.pathname)}`;
  // The SDK keeps the bare "?" before a POST form even when there is no query.
  if (query !== "" || hasForm) {
    base += `?${query}`;
  }
  if (query !== "" && hasForm) {
    base += ".";
  }
  return hasForm ? base + sortedForm(params) : base;
}

export function signatureV3(authToken: string, base: string, nonce: string): string {
  return createHmac("sha256", authToken).update(`${base}.${nonce}`).digest("base64");
}

/** R-TEL-6: true only when one of the signatures sent is the one this token gives. */
export function verifyV3(authToken: string, request: Signed): boolean {
  if (authToken === "" || request.nonce === "" || request.signature === "") {
    return false;
  }
  let base: string;
  try {
    base = signedBase(request.method, request.url, request.params);
  } catch {
    return false;
  }
  const expected = Buffer.from(signatureV3(authToken, base, request.nonce));
  for (const candidate of request.signature.split(",")) {
    const given = Buffer.from(candidate.trim());
    if (given.length === expected.length && timingSafeEqual(given, expected)) {
      return true;
    }
  }
  return false;
}
