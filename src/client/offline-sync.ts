import type { FactId } from "@/core/types";
import type { TurnInput } from "@/client/api";
import type { SessionView, TurnResponse } from "@/lib/api-types";
import type { Sealed } from "./offline-crypto";

/** One answer held on the phone, sealed, waiting for the server to grade it (R-OFF-2). */
export interface HeldAnswer {
  id: number;
  sessionId: string;
  factId: FactId;
  sealed: Sealed;
  /** When the phone held it, ISO 8601 (R-OFF-5). Missing on answers held before this field existed. */
  heldAt?: string;
}

/** The fact the server is asking now, or none once the check is no longer running. */
export function askingFact(view: SessionView): FactId | undefined {
  return view.status === "active" ? view.facts[view.factIndex]?.factId : undefined;
}

export interface SendDeps {
  view: SessionView;
  open(item: HeldAnswer): Promise<TurnInput>;
  /** The same `/api/turn` path as a live answer; null when it could not reach the server. */
  post(input: TurnInput): Promise<TurnResponse | null>;
  forget(id: number): Promise<void>;
}

export interface SendResult {
  graded: number;
  /** Held for a fact the server is no longer asking: she is asked it again live. */
  superseded: number;
  /** Still on the phone because the signal went again. */
  waiting: number;
  last: TurnResponse | null;
}

/**
 * Sends held answers in order. Each is forgotten only after the server has graded it
 * (R-OFF-4). An answer held for a fact the server is not asking (a miss kept it on an
 * earlier fact) is dropped, and that fact is asked again with signal.
 */
export async function sendHeld(items: HeldAnswer[], deps: SendDeps): Promise<SendResult> {
  const result: SendResult = { graded: 0, superseded: 0, waiting: 0, last: null };
  let view = deps.view;
  for (const [index, item] of items.entries()) {
    if (askingFact(view) !== item.factId) {
      await deps.forget(item.id);
      result.superseded += 1;
      continue;
    }
    // R-OFF-5: always marked as held, so the server flags it even when the time is missing.
    const res = await deps.post({ ...(await deps.open(item)), heldAt: item.heldAt ?? "unknown" });
    if (!res) {
      result.waiting = items.length - index;
      return result;
    }
    await deps.forget(item.id);
    result.graded += 1;
    result.last = res;
    view = res.view;
  }
  return result;
}
