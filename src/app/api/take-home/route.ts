import { takeHomeNumber } from "@/lib/take-home-number";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The number she can call after signing (R-CALL-13). Null when keyless, and the card hides. */
export function GET(): Response {
  return Response.json({ number: takeHomeNumber() }, { headers: { "cache-control": "no-store" } });
}
