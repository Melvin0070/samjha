import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";

const FRESH_MS = 30_000;
const WORKER_TIMEOUT_MS = 8_000;
const APP_TIMEOUT_MS = WORKER_TIMEOUT_MS + 5_000;
const AUTH = /^Stage (\d{13}\.[a-f0-9-]{36})\.([a-f0-9]{64})$/;

export function stageOrigin(value) {
  return typeof value === "string" && URL.canParse(value) && value.startsWith("https://") && new URL(value).origin === value;
}

// Tunnel addresses change owners. Neither a request nor a reply should be
// usable as a bearer key, a proof for another route or a later health check.
export function proof(key, ...parts) {
  return createHmac("sha256", key).update(JSON.stringify(parts)).digest("hex");
}

export function challenge(key, path, authorization) {
  const match = AUTH.exec(authorization);
  if (!key || !match) return null;
  const [, nonce, signature] = match;
  if (Math.abs(Date.now() - Number.parseInt(nonce, 10)) > FRESH_MS) return null;
  const expected = proof(key, "request", path, nonce);
  return timingSafeEqual(Buffer.from(expected), Buffer.from(signature)) ? nonce : null;
}

export function reply(key, nonce, status) {
  return { status, signature: proof(key, "reply", nonce, status) };
}

export async function probe(origin, path, key) {
  if (!stageOrigin(origin) || !key) return null;
  const nonce = `${Date.now()}.${randomUUID()}`;
  try {
    const answer = await fetch(`${origin}${path}`, {
      headers: { authorization: `Stage ${nonce}.${proof(key, "request", path, nonce)}` },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(path === "/tel/ready" ? WORKER_TIMEOUT_MS : APP_TIMEOUT_MS),
    });
    if (answer.status === 403) return "forbidden";
    if (!answer.ok) return null;
    const { signature, status } = await answer.json();
    if (signature !== proof(key, "reply", nonce, status)) return null;
    return { nonce, status };
  } catch {
    return null;
  }
}
