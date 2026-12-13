import { guarded, jsonError, readJsonObject } from "../../_lib/guard";
import { verifyFinishedRecord } from "../../_lib/record";
import { getComplianceSnapshot } from "../../_lib/record-compliance";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_EDIT_CHARS = 500;

export const POST = guarded(async (request: Request) => {
  const body = await readJsonObject(request);
  if (body instanceof Response) return body;
  const { id, turn, text } = body;
  if (typeof id !== "string" || !id || typeof turn !== "number" || !Number.isSafeInteger(turn) || turn < 0
      || typeof text !== "string" || text.length > MAX_EDIT_CHARS) {
    return jsonError("invalid record edit", 400);
  }
  const snapshot = await getComplianceSnapshot().catch(() => null);
  if (!snapshot) return jsonError("compliance records unavailable", 503);
  const record = snapshot.records.find((item) => item.id === id);
  if (!record) return jsonError("record not found", 404);
  if (turn >= record.ledger.length) return jsonError("invalid turn", 400);
  const copy = structuredClone(record);
  copy.ledger[turn].textEn = text;
  return Response.json(verifyFinishedRecord(copy));
});
