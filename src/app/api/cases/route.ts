import { verifyToken } from "@/lib/token";
import { getAsrSources } from "@/providers/registry";
import { casePrompt, confirmation, reportedAmount, type CaseResponse } from "../_lib/case-lines";
import { decideCase, draftCase, listCases } from "../_lib/cases";
import { guarded, jsonError, MAX_TURN_BYTES, readFormCapped } from "../_lib/guard";
import { hearAll } from "../_lib/hear";
import { rateLimited } from "../_lib/rate-limit";
import { saveFinishedRecord } from "../_lib/record";

export const runtime = "nodejs";
const MAX_REPORT_CHARS = 300;
const MAX_AUDIO_BYTES = 2 * 1024 * 1024;
const DRAFT_ID = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/u;
const answer = (body: CaseResponse) => Response.json(body, { headers: { "Cache-Control": "no-store" } });

export const POST = guarded(async (request: Request) => {
  const form = await readFormCapped(request, MAX_TURN_BYTES);
  if (form instanceof Response) return form;
  const token = form.get("token");
  const state = typeof token === "string" ? verifyToken(token) : null;
  if (!state) return jsonError("invalid token", 401);
  if (state.status === "active") return jsonError("finish the check first", 409);
  if (rateLimited("cases", request, state.id)) return jsonError("rate limited", 429);
  const { lang } = state;
  const audio = form.get("audio");
  const text = form.get("text");
  const draftId = form.get("draftId");
  if (draftId !== null && (typeof draftId !== "string" || !DRAFT_ID.test(draftId))) {
    return jsonError("invalid draft", 400);
  }
  if (["audio", "text", "draftId"].some((field) => form.getAll(field).length > 1) || (audio !== null && text !== null)) {
    return jsonError("send a single answer", 400);
  }
  const readings: string[] = [];
  if (audio instanceof Blob && audio.size > 0) {
    if (audio.size > MAX_AUDIO_BYTES) return jsonError("audio too large", 413);
    const sources = getAsrSources();
    if (!sources.length) return jsonError("key not set", 503, "asr");
    const heard = await hearAll(sources, audio, { lang });
    if (heard.length !== sources.length) return jsonError("speech recognition incomplete", 502, "asr");
    readings.push(...heard.map((source) => source.text));
  } else if (typeof text === "string") {
    readings.push(text);
  } else if (audio !== null || text !== null || draftId !== null) {
    return jsonError("send audio or text", 400);
  }
  if (readings.some((reading) => reading.length > MAX_REPORT_CHARS)) return jsonError("answer too long", 413);

  try {
    const record = await saveFinishedRecord(state, { channel: "app" });
    if (!record) return jsonError("check unavailable", 409);
    if (!readings.length) return answer({ status: "history", cases: await listCases(record) });
    if (!draftId) {
      const amounts = readings.map(reportedAmount);
      const amount = amounts[0];
      if (amount === null || amounts.some((other) => other !== amount)) {
        return answer({ status: "unclear", prompt: casePrompt(lang, "report") });
      }
      return answer({ status: "draft", draftId: await draftCase(record, amount), amount, prompt: casePrompt(lang, amount) });
    }

    const choices = readings.map(confirmation);
    const choice = choices[0];
    if (choice === "unclear" || choices.some((other) => other !== choice)) {
      return answer({ status: "unclear", prompt: casePrompt(lang, "confirm") });
    }
    const result = await decideCase(record, draftId, choice);
    if (!result) return jsonError("draft expired or closed", 409);
    if (result === "cancelled") return answer({ status: "cancelled", prompt: casePrompt(lang, "cancelled") });
    return answer({ status: "filed", case: result, prompt: casePrompt(lang, result) });
  } catch {
    return jsonError("verified case store unavailable", 503, "store");
  }
});
