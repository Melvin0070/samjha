import { getConfig } from "@/lib/config";
import { verifyPlivoSignature } from "@/telephony/plivo-signature";
import { jsonError } from "../../_lib/guard";

const MAX_WEBHOOK_BYTES = 16 * 1024;

export type Webhook = { ok: true; params: Record<string, string> } | { ok: false; response: Response };

/**
 * Reads a Plivo webhook and verifies its V3 signature before anything else (R-TEL-6).
 * The signed URL is the public one Plivo called, not the one the tunnel or proxy hands us.
 */
export async function readSignedWebhook(request: Request, path: string): Promise<Webhook> {
  const { plivoAuthToken, publicBaseUrl } = getConfig();
  if (!plivoAuthToken || !publicBaseUrl) {
    return { ok: false, response: jsonError("key not set", 503, "carrier") };
  }
  if (Number(request.headers.get("content-length")) > MAX_WEBHOOK_BYTES) {
    return { ok: false, response: jsonError("too large", 413) };
  }
  const params: Record<string, string> = {};
  if (request.method === "POST") {
    const form = await request.formData();
    for (const [name, value] of form) {
      if (typeof value === "string") params[name] = value;
    }
  }
  const valid = verifyPlivoSignature(
    {
      method: request.method === "GET" ? "GET" : "POST",
      url: `${publicBaseUrl}${path}`,
      params,
      signatureHeader: request.headers.get("x-plivo-signature-v3"),
      nonce: request.headers.get("x-plivo-signature-v3-nonce"),
    },
    plivoAuthToken,
  );
  if (!valid) return { ok: false, response: jsonError("bad signature", 403) };
  return { ok: true, params };
}

export function xmlResponse(xml: string): Response {
  return new Response(xml, { headers: { "content-type": "application/xml; charset=utf-8" } });
}
