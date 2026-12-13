import { storeEndpoint } from "@/app/api/_lib/store";
import { readStoreStatus } from "@/app/api/health/store-status";
import { getConfig } from "@/lib/config";
import { outboundProblem } from "./outbound";
import { callsRemaining } from "./place";
import { proof, stageOrigin } from "./stage-probe.mjs";
import type { WorkerConfig } from "./worker";

export function sharedKeys(key: string, nonce: string, secret: string) {
  const config = getConfig();
  const endpoint = storeEndpoint();
  return {
    redis: endpoint ? proof(key, nonce, "redis", endpoint) : null,
    session: proof(key, nonce, "session", secret),
    speech: proof(key, nonce, "speech", config.openaiKey, config.sarvamKey),
  };
}

export async function workerStatus(config: WorkerConfig, nonce: string, nowMs: number) {
  const from = config.carrier?.from ?? "";
  const to = config.demoPhone ?? "";
  const carrier = Boolean(config.authToken && config.carrier?.authId && !outboundProblem({ from, to }));
  const store = await readStoreStatus(config.store);
  const left = store.available ? await callsRemaining(config.store, nowMs).catch(() => null) : null;
  return {
    ...sharedKeys(config.callKey ?? "", nonce, config.secret),
    workerUrl: stageOrigin(config.publicUrl) ? config.publicUrl : null,
    carrier,
    left,
    store: { kind: store.kind, available: left !== null },
  };
}
