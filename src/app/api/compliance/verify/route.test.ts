import { afterEach, expect, it, vi } from "vitest";
import { SEED_LOAN } from "@/core/loan";
import { createSession } from "@/core/session";
import { saveFinishedRecord } from "../../_lib/record";
import { getComplianceSnapshot } from "../../_lib/record-compliance";
import { getStore, resetStoreForTests } from "../../_lib/store";
import { POST } from "./route";

const FIRST_WORD = /^\S+/u;
const check = (body: unknown) => POST(new Request("http://localhost/api/compliance/verify", {
  method: "POST", body: JSON.stringify(body),
}));

afterEach(() => {
  vi.restoreAllMocks();
  resetStoreForTests();
});

it("R-COMP-2: changing a word breaks the copy at exactly that turn and leaves stored and seeded originals intact", async () => {
  const { state } = createSession(SEED_LOAN, "hi", "record-test", "2026-12-13T04:00:00.000Z");
  await saveFinishedRecord({ ...state, status: "declined" }, { channel: "app" });
  const before = await getComplianceSnapshot();
  for (const record of before.records.slice(0, 2)) {
    const turn = record.seeded ? record.ledger.length - 1 : 0;
    const text = record.ledger[turn].textEn;
    const copy = await check({ id: record.id, turn, text: text.replace(FIRST_WORD, "Edited") });
    expect(copy.status).toBe(200);
    expect(await copy.json()).toEqual({ valid: false, brokenTurn: turn });
    const original = await check({ id: record.id, turn, text });
    expect(await original.json()).toEqual({ valid: true, brokenTurn: null });
  }
  expect(await getComplianceSnapshot()).toEqual(before);
});

it("R-COMP-2: an unknown record, invalid turn or oversized edit cannot be verified", async () => {
  const { records } = await getComplianceSnapshot();
  const { id, ledger } = records[0];
  expect((await check({ id: "missing", turn: 0, text: "edit" })).status).toBe(404);
  for (const turn of [-1, 0.5, "0", ledger.length]) {
    expect((await check({ id, turn, text: "edit" })).status).toBe(400);
  }
  for (const text of [null, {}, "x".repeat(501)]) {
    expect((await check({ id, turn: 0, text })).status).toBe(400);
  }
});

it("R-COMP-2: a store failure never validates an edit or echoes its content", async () => {
  vi.spyOn(getStore(), "list").mockRejectedValue(new Error("private-store-detail"));
  const response = await check({ id: "missing", turn: 0, text: "private-edit" });
  expect(response.status).toBe(503);
  expect(await response.json()).toEqual({ error: "compliance records unavailable" });
});
