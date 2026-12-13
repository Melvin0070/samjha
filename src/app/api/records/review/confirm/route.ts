import { guarded, jsonError, readJsonObject } from "../../../_lib/guard";
import { draftKey, hasFigures, REVIEWERS, sumsProblem, type LetterDraft } from "../../../_lib/record-review";
import { getStore } from "../../../_lib/store";

const DRAFT_ID = /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/u;

export const POST = guarded(async (request: Request) => {
  const body = await readJsonObject(request);
  if (body instanceof Response) return body;
  const { id, reviewer, confirmed } = body;
  if (Object.keys(body).length !== 3 || typeof id !== "string" || !DRAFT_ID.test(id) ||
      typeof reviewer !== "string" || !REVIEWERS.includes(reviewer) || confirmed !== true) {
    return jsonError("Choose a named reviewer and confirm this draft.", 400);
  }
  try {
    const store = getStore();
    const key = draftKey(id);
    const raw = await store.get(key);
    if (!raw) return jsonError("This draft has expired. Read the letter again.", 404);
    const draft = JSON.parse(raw) as LetterDraft;
    if (draft.id !== id || !hasFigures(draft.figures)) return jsonError("Invalid draft.", 422);
    const problem = sumsProblem(draft.figures);
    if (problem) return jsonError(problem, 422);
    const receipt = { id, reviewer, reviewedAt: new Date().toISOString() };
    const reviewed = { ...receipt, source: draft.source, figures: draft.figures };
    if (!await store.setIfAbsent(`${key}:reviewed`, JSON.stringify(reviewed))) {
      return jsonError("This draft was already confirmed.", 409);
    }
    return Response.json(receipt);
  } catch {
    return jsonError("Review store unavailable.", 503);
  }
});
