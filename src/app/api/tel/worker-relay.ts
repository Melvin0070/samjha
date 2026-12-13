import { jsonError } from "../_lib/guard";

const WORKER_WAIT_MS = 10_000;
const HTTP_UNAVAILABLE = 503;
const HTTP_BAD_GATEWAY = 502;

export function phoneWorker(): { url: string; key: string } | null {
  const url = process.env.TEL_WORKER_URL?.trim().replace(/\/$/, "") ?? "";
  const key = process.env.TEL_WORKER_KEY?.trim() ?? "";
  return url === "" || key === "" ? null : { url, key };
}

export async function relayPhoneWorker(path: string, init: RequestInit): Promise<Response> {
  const to = phoneWorker();
  if (!to) {
    return jsonError("key not set", HTTP_UNAVAILABLE, "phone");
  }
  try {
    const answer = await fetch(`${to.url}${path}`, {
      ...init,
      headers: { ...init.headers, authorization: `Bearer ${to.key}` },
      signal: AbortSignal.timeout(WORKER_WAIT_MS),
      cache: "no-store",
    });
    return Response.json(await answer.json(), { status: answer.status });
  } catch {
    return jsonError("the phone worker did not answer", HTTP_BAD_GATEWAY, "phone");
  }
}
