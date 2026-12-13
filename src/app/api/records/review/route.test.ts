import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { LOANS, SEED_LOAN } from "@/core/loan";
import { resetConfigForTests } from "@/lib/config";
import { getStore, resetStoreForTests } from "../../_lib/store";
import { POST } from "./route";
import { POST as confirm } from "./confirm/route";

const network = vi.fn<typeof fetch>();
const reviewer = "Anita Rao";
const officerCode = "sk-test-officer";
const workerKey = "sk-test-worker";
const { id, borrowerName, ...figures } = SEED_LOAN;
const post = (body: unknown, code?: string) => new Request("http://test/api/records/review", {
  method: "POST", body: JSON.stringify(body),
  headers: { "Content-Type": "application/json", ...(code ? { Authorization: `Bearer ${code}` } : {}) },
});
const photo = () => post({ source: "photo" }, officerCode);
function stubReading(terms: unknown) {
  vi.stubEnv("OPENAI_API_KEY", "sk-test");
  resetConfigForTests();
  network.mockResolvedValueOnce(Response.json({
    output: [{ content: [{ type: "output_text", text: JSON.stringify(terms) }] }],
  }));
}

beforeEach(() => {
  vi.stubGlobal("fetch", network);
  vi.stubEnv("MOCK", "0");
  vi.stubEnv("OPENAI_API_KEY", "");
  vi.stubEnv("VERCEL", undefined);
  vi.stubEnv("STAGE_APP_URL", "https://stage.example.test");
  vi.stubEnv("TEL_OFFICER_CODE", officerCode);
  vi.stubEnv("TEL_WORKER_KEY", workerKey);
  resetConfigForTests();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  network.mockReset();
  resetStoreForTests();
  resetConfigForTests();
});

it("R-LOAD-15: the keyless sample saves once after explicit named review, without issuing a loan", async () => {
  expect((await POST(photo())).status).toBe(503);
  const draft = await (await POST(post({ source: "example" }))).json();
  expect(draft).toMatchObject({ source: "example", figures, problem: null });
  expect(JSON.stringify(draft)).not.toContain(borrowerName);
  expect(JSON.stringify(draft)).not.toContain(id);
  expect(network).not.toHaveBeenCalled();
  const request = { id: draft.id, reviewer, confirmed: true };
  for (const edit of [{ reviewer: "" }, { reviewer: "Unknown" }, { confirmed: false }, { figures }, { payout: "changed" }]) {
    expect((await confirm(post({ ...request, ...edit }))).status).toBe(400);
  }
  const results = await Promise.all([confirm(post(request)), confirm(post(request))]);
  expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
  const receipt = await results.find((r) => r.ok)!.json();
  expect(receipt).toEqual({ id: draft.id, reviewer, reviewedAt: expect.any(String) });
  expect(LOANS[draft.id]).toBeUndefined();
});

it("R-LOAD-15: a keyed stage requires the officer code for photo extraction", async () => {
  stubReading(figures);
  for (const code of [undefined, "wrong-code", workerKey]) {
    expect((await POST(post({ source: "photo" }, code))).status).toBe(403);
  }
  expect((await POST(post({ source: "example" }))).status).toBe(200);
  expect(network).not.toHaveBeenCalled();
});

it("R-LOAD-15: serverless deployments never extract the photo", async () => {
  vi.stubEnv("VERCEL", "1");
  stubReading(figures);
  expect((await POST(photo())).status).toBe(503);
  expect(network).not.toHaveBeenCalled();
});

it("R-LOAD-15: a keyed server outside the stage never extracts the photo", async () => {
  vi.stubEnv("STAGE_APP_URL", undefined);
  stubReading(figures);
  expect((await POST(photo())).status).toBe(503);
  expect(network).not.toHaveBeenCalled();
});

it.each([undefined, workerKey])("R-LOAD-15: photo extraction needs dedicated officer credentials (%s)", async (code) => {
  vi.stubEnv("TEL_OFFICER_CODE", code);
  stubReading(figures);
  expect((await POST(photo())).status).toBe(503);
  expect(network).not.toHaveBeenCalled();
});

it("R-LOAD-15: only the illustrative image goes to extraction and only figures return", async () => {
  stubReading(figures);
  expect((await POST(post({ source: "photo", image: "other" }, officerCode))).status).toBe(400);
  const draft = await (await POST(photo())).json();
  expect(draft).toMatchObject({ source: "photo", figures, problem: null });
  expect(network).toHaveBeenCalledTimes(1);
  const sent = JSON.parse(String(network.mock.calls[0][1]?.body));
  expect(sent.store).toBe(false);
  expect(sent.input[0].content[0].image_url).toMatch(/^data:image\/png;base64,iVBOR/);
  expect(JSON.stringify(draft)).not.toContain("base64");
  expect((await confirm(post({ id: draft.id, reviewer, confirmed: true }))).status).toBe(200);
});

it.each([
  [{ cashInHand: figures.cashInHand + 1 }, "cash in hand"],
  [{ totalRepayment: figures.totalRepayment - 1 }, "total repayment"],
])("R-LOAD-15: reject a one-rupee mismatch in %o even on direct confirmation", async (change, message) => {
  stubReading({ ...figures, ...change });
  const draft = await (await POST(photo())).json();
  expect(draft.problem).toContain(message);
  expect((await confirm(post({ id: draft.id, reviewer, confirmed: true }))).status).toBe(422);
});

it.each([{ fee: null }, { weeks: "52" }, { instalmentDay: "unknown" }, { borrower: "unexpected" }])(
  "R-LOAD-15: reject incomplete or untrusted output %o", async (change) => {
    stubReading({ ...figures, ...change });
    expect((await POST(photo())).status).toBe(422);
  },
);

it("R-LOAD-15: the provider and draft store fail closed", async () => {
  vi.stubEnv("OPENAI_API_KEY", "sk-test");
  network.mockRejectedValueOnce(new Error("service unavailable"));
  expect((await POST(photo())).status).toBe(502);
  vi.spyOn(getStore(), "setIfAbsent").mockRejectedValue(new Error("storage unavailable"));
  expect((await POST(post({ source: "example" }))).status).toBe(503);
});

it("R-LOAD-15: exhausted image reads stop before the provider", async () => {
  vi.stubEnv("OPENAI_API_KEY", "sk-test");
  vi.spyOn(getStore(), "incr").mockResolvedValue(11);
  expect((await POST(photo())).status).toBe(429);
  expect(network).not.toHaveBeenCalled();
});
