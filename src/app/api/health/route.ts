import { getConfig } from "@/lib/config";
import type { HealthResponse } from "@/lib/api-types";
import { guarded } from "../_lib/guard";
import { providerStatus } from "@/providers/registry";
import { readStoreStatus } from "./store-status";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = guarded(async () => {
  const providers = providerStatus();
  const keyed = Object.values(providers).some((p) => !p.keyNotSet);
  const body: HealthResponse & { devSessionSecret: boolean } = {
    ok: true,
    mode: keyed ? "keyed" : "keyless",
    providers,
    store: await readStoreStatus(),
    devSessionSecret: getConfig().usingDevSecret,
  };
  return Response.json(body, { headers: { "cache-control": "no-store" } });
});
