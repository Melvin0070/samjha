import { afterEach, expect, it, vi } from "vitest";
import { draftKey, exampleFigures, REVIEWERS } from "../../../_lib/record-review";
import { getStore, resetStoreForTests } from "../../../_lib/store";
import { POST } from "./route";

afterEach(() => {
  vi.restoreAllMocks();
  resetStoreForTests();
});

it("R-LOAD-15: an expired or invalid draft cannot be confirmed, and a store failure refuses the review", async () => {
  const id = crypto.randomUUID();
  const request = () => new Request("http://test/api/records/review/confirm", {
    method: "POST", body: JSON.stringify({ id, reviewer: REVIEWERS[0], confirmed: true }),
  });
  const store = getStore();
  expect((await POST(request())).status).toBe(404);
  const figures = { ...exampleFigures(), cashInHand: 0 };
  await store.set(draftKey(id), JSON.stringify({ id, source: "example", figures, problem: null }));
  expect((await POST(request())).status).toBe(422);
  expect(await store.get(`${draftKey(id)}:reviewed`)).toBeNull();
  vi.spyOn(store, "get").mockRejectedValue(new Error("store offline"));
  expect((await POST(request())).status).toBe(503);
});
