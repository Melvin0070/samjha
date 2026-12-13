import { expect, it, vi } from "vitest";
import { saveFinishedRecord } from "@/app/api/_lib/record";
import { claimRelease } from "@/app/api/_lib/record-release-proof";
import { memoryStore } from "@/app/api/_lib/store";
import { SECOND_LOAN, SEED_LOAN } from "@/core/loan";
import { createSession } from "@/core/session";
import type { Loan } from "@/core/types";
import type { PlaceDeps } from "./place";
import { loadUnopenedPrivateCheck, openPrivateCheck, placePrivateCheck } from "./private-check-invites";

const NOW = Date.parse("2026-12-13T00:00:00Z");

function dependencies() {
  let ref = 0;
  const send = vi.fn<PlaceDeps["send"]>().mockResolvedValue(true);
  return {
    store: memoryStore(), publicUrl: "https://worker.test", nowMs: () => NOW, newRef: () => `private-id-${++ref}`,
    carrier: { authId: "MA-test", authToken: "sk-test", from: `+9180${"1".repeat(8)}` },
    demoPhone: `+91${"7".repeat(8)}12`, send,
  } satisfies PlaceDeps;
}

async function finished(deps: PlaceDeps, loan: Loan, released: boolean) {
  const { state } = createSession(loan, "hi", loan.id, new Date(NOW).toISOString(), "signing");
  state.status = "passed";
  state.facts = state.facts.map((fact) => ({ ...fact, status: "passed" }));
  const record = await saveFinishedRecord(state, { channel: "app" }, deps.store);
  if (!record) throw new Error("Missing sealed record");
  if (released) await claimRelease(deps.store, state);
  return record;
}

it("R-TEL-34: only the exact released demonstration can produce one private stream on the test phone", async () => {
  const deps = dependencies();
  const record = await finished(deps, SEED_LOAN, false);
  expect(await placePrivateCheck(deps, record.id)).toMatchObject({ ok: false, status: 409 });
  expect(deps.send).not.toHaveBeenCalled();
  await finished(deps, SEED_LOAN, true);
  const [first, second] = await Promise.all([placePrivateCheck(deps, record.id), placePrivateCheck(deps, record.id)]);
  const invited = first.ok ? first : second;
  if (!invited.ok) throw new Error("Missing private invite");
  expect(deps.send).toHaveBeenCalledOnce();
  expect(JSON.parse(deps.send.mock.calls[0][0].init.body)).toMatchObject({
    to: deps.demoPhone.slice(1), answer_url: `https://worker.test/tel/answer/hi/${invited.ref}`,
  });
  expect(await loadUnopenedPrivateCheck(deps.store, invited.ref, "mai")).toBeNull();
  expect(await loadUnopenedPrivateCheck(deps.store, invited.ref, "hi")).toEqual(record);
  const starts = await Promise.all([openPrivateCheck(deps.store, invited.ref), openPrivateCheck(deps.store, invited.ref)]);
  expect(starts.filter(Boolean)).toHaveLength(1);
  expect(await loadUnopenedPrivateCheck(deps.store, invited.ref, "hi")).toBeNull();
});

it("R-TEL-34: a different completed loan has no private invitation or household readout", async () => {
  const deps = dependencies();
  const record = await finished(deps, SECOND_LOAN, true);
  expect(await placePrivateCheck(deps, record.id)).toMatchObject({ ok: false, status: 409 });
  expect(deps.send).not.toHaveBeenCalled();
});

it("R-TEL-34: uncertain carrier acceptance keeps the claim and never retries a ring", async () => {
  const deps = dependencies();
  const record = await finished(deps, SEED_LOAN, true);
  deps.send.mockRejectedValueOnce(new Error("transport uncertain"));
  expect(await placePrivateCheck(deps, record.id)).toMatchObject({ ok: false, status: 409 });
  expect(await placePrivateCheck(deps, record.id)).toMatchObject({ ok: false, status: 409 });
  expect(deps.send).toHaveBeenCalledOnce();
});
