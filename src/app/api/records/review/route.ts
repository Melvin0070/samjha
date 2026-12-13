import { getConfig } from "@/lib/config";
import { guarded, jsonError, readJsonObject } from "../../_lib/guard";
import { rateLimited } from "../../_lib/rate-limit";
import { draftKey, exampleFigures, hasFigures, readPhoto, REVIEW_TTL_SECONDS, sumsProblem, type LetterDraft } from "../../_lib/record-review";
import { getStore, STORE_PREFIX } from "../../_lib/store";

const MAX_READS = 10;
const HOUR_SECONDS = 3600;

export const POST = guarded(async (request: Request) => {
  if (rateLimited("session", request)) return jsonError("Too many review requests.", 429);
  const body = await readJsonObject(request);
  if (body instanceof Response) return body;
  const { source } = body;
  if (Object.keys(body).length !== 1 || (source !== "example" && source !== "photo")) {
    return jsonError("Choose the supplied example or photo.", 400);
  }

  try {
    const store = getStore();
    let figures: unknown;
    if (source === "photo") {
      if (!getConfig().openaiKey) return jsonError("Photo reader is unavailable.", 503);
      const count = await store.incr(`${STORE_PREFIX.limit}letter:photo`, HOUR_SECONDS);
      if (count > MAX_READS) return jsonError("Hourly photo reading limit reached.", 429);
      try {
        figures = await readPhoto();
      } catch {
        return jsonError("Photo reader could not read the letter.", 502);
      }
    } else {
      figures = exampleFigures();
    }
    if (!hasFigures(figures)) return jsonError("The reader could not identify all the figures.", 422);
    const draft: LetterDraft = { id: crypto.randomUUID(), source, figures, problem: sumsProblem(figures) };
    if (!await store.setIfAbsent(draftKey(draft.id), JSON.stringify(draft), REVIEW_TTL_SECONDS)) {
      return jsonError("Draft already exists.", 409);
    }
    return Response.json(draft);
  } catch {
    return jsonError("Review store unavailable.", 503);
  }
});
