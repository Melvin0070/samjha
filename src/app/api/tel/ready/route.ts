import { getConfig } from "@/lib/config";
import { challenge, probe, reply } from "@/telephony/stage-probe.mjs";
import { sharedKeys } from "@/telephony/stage-status";
import { guarded } from "../../_lib/guard";
import { getStore, storeKind, STORE_PREFIX } from "../../_lib/store";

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
  const appStore = await getStore().get(`${STORE_PREFIX.call}stage`).then(storeKind).catch(() => null);
  return respond({
    worker: "connected",
    workerUrl,
    publicUrl: worker.status.workerUrl,
    session: !config.usingDevSecret && keys.session === worker.status.session,
    speech: Boolean(config.openaiKey || config.sarvamKey) && keys.speech === worker.status.speech,
    carrier: worker.status.carrier,
    appStore,
    workerStore: worker.status.store,
    left: worker.status.left,
  });
});
