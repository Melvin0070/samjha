import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { gradeTurn } from "@/app/api/_lib/turn-engine";
import { SEED_LOAN } from "@/core/loan";
import { createSession } from "@/core/session";
import type { Lang, SessionState, StepResult } from "@/core/types";
import { createCall, MAX_SILENCES } from "./call-flow";
import { simulateCall } from "./simulator";

const ANSWERS_DIR = join(process.cwd(), "evals", "fixtures", "tel");
const TS = "2026-12-13T00:00:00.000Z";

const clip = (id: string): Uint8Array => readFileSync(join(ANSWERS_DIR, `${id}.ulaw`));

async function judge(session: SessionState, id: string): Promise<StepResult | null> {
  const graded = await gradeTurn(session, { kind: "sample", id });
  return graded.ok ? graded.result : null;
}

function call(lang: Lang) {
  return createCall(createSession(SEED_LOAN, lang, `sim-${lang}`, TS));
}

describe("a simulated call with no keys", () => {
  for (const lang of ["hi", "bho", "mai"] as const) {
    it(`R-TEL-18: in ${lang}, six correct answers on the committed clips pass the check and hang up`, async () => {
      const done = await simulateCall(call(lang), { answer: () => "correct", clip, grade: judge });
      expect(done.state.session.status).toBe("passed");
      expect(done.state.phase).toBe("ended");
      expect(done.effects.at(-1)).toEqual({ type: "hangup", reason: "finished" });
      expect(done.effects).toContainEqual({ type: "hangup", reason: "finished" });
      for (const turn of done.state.session.ledger.filter((t) => t.speaker === "borrower")) {
        expect(turn.channel).toBe("sample");
      }
    });
  }

  it("R-TEL-18: a wrong answer gets a second explanation, and the right one then passes", async () => {
    const done = await simulateCall(call("hi"), {
      answer: (_session, _fact, turn) => (turn === 0 ? "wrong" : "correct"),
      clip,
      grade: judge,
    });
    const second = done.effects.filter((e) => e.type === "play")[1];
    // The judge resolves the second explanation to text (keyless: a canned variant) before it comes back.
    expect(second?.items.some((i) => i.kind === "reexplain" || i.kind === "dynamic")).toBe(true);
    expect(done.graded[0]).toBe("cash_in_hand.hi.wrong");
    expect(done.state.session.status).toBe("passed");
  });

  it("R-TEL-11: a caller who never speaks is asked again, then told a person will call, with nothing counted", async () => {
    const done = await simulateCall(call("hi"), { answer: () => null, clip, grade: judge });
    expect(done.graded).toEqual([]);
    expect(done.state.silences).toBe(MAX_SILENCES);
    expect(done.state.endReason).toBe("silence");
    expect(done.state.session.facts.every((f) => f.failures === 0)).toBe(true);
  });
});
