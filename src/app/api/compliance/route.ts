import { jsonError } from "../_lib/guard";
import { getComplianceSnapshot } from "../_lib/record-compliance";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  try {
    const snapshot = await getComplianceSnapshot();
    return Response.json(snapshot, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return jsonError("compliance records unavailable", 503);
  }
}
