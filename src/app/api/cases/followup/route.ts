import { confirmation } from "../../_lib/case-lines";
import {
  authorized, checkBackFor, checkBackStart, decisionFor, followupEnabled, notify, review, startPrivateCheck,
} from "../../_lib/case-followup";
import { listCases } from "../../_lib/cases";
import { guarded, jsonError, readJsonObject } from "../../_lib/guard";
import { rateLimited } from "../../_lib/rate-limit";
import { readRecord } from "../../_lib/record";
import { getStore } from "../../_lib/store";

export const runtime = "nodejs";

const MAX_ANSWER = 100;
const RECORD_ID = /^[\w-]{43}$/u;
const answer = (value: unknown): value is string => typeof value === "string" && !!value.trim() && value.length <= MAX_ANSWER;
const result = (body: unknown) => Response.json(body, { headers: { "cache-control": "no-store" } });

export const POST = guarded(async (request: Request) => {
  if (!followupEnabled()) return jsonError("operator access is off", 503);
  if (rateLimited("followup", request)) return jsonError("rate limited", 429);
  if (!authorized(request)) return jsonError("invalid operator code", 403);
  const body = await readJsonObject(request);
  if (body instanceof Response) return body;
  const { action, recordId, ref, decision, receipt, loan, insurance } = body;
  if (typeof recordId !== "string" || !RECORD_ID.test(recordId)) return jsonError("unknown record", 404);
  const only = (...fields: string[]) => Object.keys(body).every((key) => ["action", "recordId", ...fields].includes(key));
  try {
    const record = await readRecord(getStore(), recordId);
    if (!record || record.seeded || !record.demo) return jsonError("unknown demo record", 404);
    if (action === "review" && only()) return result(await review(record, await listCases(record)));
    if (action === "private-start") {
      if (!only()) return jsonError("unexpected input", 400);
      const status = await startPrivateCheck(record);
      if (status === "unavailable") return jsonError("private test call unavailable", 503);
      if (status === "not_released") return jsonError("a verified release is required", 409);
      if (status === "already_recorded") return jsonError("private check already recorded", 409);
      if (status === "unknown") return jsonError("private test call unconfirmed or already requested", 409);
      return result({ status });
    }
    if (action === "start" || action === "complete") {
      if (record.outcome !== "passed") return jsonError("a passed demo check is required", 409);
      const start = checkBackStart(record);
      if (action === "start") {
        if (!only()) return jsonError("unexpected input", 400);
        if (await checkBackFor(record)) return jsonError("check-back already recorded", 409);
        return result(start);
      }
      if (receipt !== start.receipt) return jsonError("start this check-back first", 409);
      const chosen = record.insurance === "chosen";
      if (!only("receipt", "loan", "insurance") || !answer(loan) || (chosen ? !answer(insurance) : insurance !== undefined)) {
        return jsonError("answer only the questions asked", 400);
      }
      const entry = { loan: confirmation(loan), insurance: typeof insurance === "string" ? confirmation(insurance) : null, at: new Date().toISOString() };
      const saved = await checkBackFor(record, entry);
      if (saved?.loan !== entry.loan || saved.insurance !== entry.insurance) return jsonError("different answers already recorded", 409);
      return result({ checkBack: saved });
    }
    if (typeof ref !== "string" || (action !== "decide" && action !== "notify")) return jsonError("unknown request", 400);
    const complaint = (await listCases(record)).find((item) => item.ref === ref);
    if (!complaint) return jsonError("unknown case", 404);
    if (action === "decide") {
      if (!only("ref", "decision") || (decision !== "upheld" && decision !== "not_upheld")) return jsonError("invalid decision", 400);
      const saved = await decisionFor(record, complaint, { ref, decision, at: new Date().toISOString() });
      if (saved?.decision !== decision) return jsonError("different decision already recorded", 409);
      return result({ decision: saved });
    }
    if (!only("ref")) return jsonError("unexpected input", 400);
    const saved = await decisionFor(record, complaint);
    if (!saved) return jsonError("record a decision first", 409);
    const status = await notify(record, saved);
    if (status === "unavailable") return jsonError("phone unavailable", 503);
    if (status === "unknown") return jsonError("call unconfirmed, repeat blocked", 409);
    return result({ status });
  } catch {
    return jsonError("verified follow-up unavailable", 503);
  }
});
