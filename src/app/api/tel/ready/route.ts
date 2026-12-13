import { getConfig } from "@/lib/config";
import { challenge, probe, reply } from "@/telephony/stage-probe.mjs";
import { sharedKeys } from "@/telephony/stage-status";
import { guarded } from "../../_lib/guard";
import { readStoreStatus } from "../../health/store-status";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = guarded(async (request: Request) => {
  if (!process.env.STAGE_APP_URL) return new Response(null, { status: 404 });
  const key = process.env.TEL_WORKER_KEY?.trim();
  const nonce = challenge(key, "/api/tel/ready", request.headers.get("authorization"));
  if (!nonce || !key) return new Response(null, { status: 403 });
  const workerUrl = process.env.TEL_WORKER_URL?.trim();
  const worker = await probe(workerUrl, "/tel/ready", key);
  const respond = (status: object) => Response.json(reply(key, nonce, status), { headers: { "cache-control": "no-store" } });
  if (!worker || worker === "forbidden") return respond({ worker });

  const config = getConfig();
  const keys = sharedKeys(key, worker.nonce, config.sessionSecret);
  const appStore = await readStoreStatus();
  return respond({
    worker: "connected",
    workerUrl,
    publicUrl: worker.status.workerUrl,
    session: !config.usingDevSecret && keys.session === worker.status.session,
    speech: Boolean(config.openaiKey && config.sarvamKey) && keys.speech === worker.status.speech,
    carrier: worker.status.carrier,
    appStore,
    sameRedis: keys.redis !== null && keys.redis === worker.status.redis,
    workerStore: worker.status.store,
    left: worker.status.left,
  });
});
