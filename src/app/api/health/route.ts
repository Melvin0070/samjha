import { getConfig } from "@/lib/config";
import type { HealthResponse } from "@/lib/api-types";
import { providerStatus } from "@/providers/registry";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const providers = providerStatus();
  const keyed = Object.values(providers).some((p) => !p.keyNotSet);
  const body: HealthResponse & { devSessionSecret: boolean } = {
    ok: true,
    mode: keyed ? "keyed" : "keyless",
    providers,
    devSessionSecret: getConfig().usingDevSecret,
  };
  return Response.json(body);
}
