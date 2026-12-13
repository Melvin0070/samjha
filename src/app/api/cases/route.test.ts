import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { SEED_LOAN } from "@/core/loan";
import { createSession } from "@/core/session";
import type { Lang } from "@/core/types";
import { signState } from "@/lib/token";
import { getAsrSources } from "@/providers/registry";
import { resetRateLimitsForTests } from "../_lib/rate-limit";
import { listFinishedRecords, saveFinishedRecord } from "../_lib/record";
import { getStore, resetStoreForTests } from "../_lib/store";
import { POST } from "./route";

vi.mock("@/providers/registry", () => ({ getAsrSources: vi.fn(() => []) }));
const START = "2026-12-13T00:00:00.000Z";
const REPORT = "Agent private-marker wants ₹500 extra";
const AUDIO = new Blob(["mock voice"]);

async function completed(id = "check", lang: Lang = "hi") {
  const { state } = createSession(SEED_LOAN, lang, id, START);
  const end = { ...state, status: "branch_review" as const };
  await saveFinishedRecord(end, { channel: "app" });
  return signState(end);
}

function send(token: string, reply?: Blob | string, draftId?: string) {
  const form = new FormData();
  form.set("token", token);
  if (typeof reply === "string") form.set("text", reply);
  else if (reply) form.set("audio", reply);
  if (draftId) form.set("draftId", draftId);
  return POST(new Request("http://localhost/api/cases", { method: "POST", body: form }));
}

function hear(first: string, second: string) {
  vi.mocked(getAsrSources).mockReturnValue(([first, second]).map((text) => ({
    name: "sarvam",
    transcribe: async () => ({ text, provider: "sarvam", textEn: "", durationSec: null }),
  })));
}

beforeEach(() => {
  resetStoreForTests();
  resetRateLimitsForTests();
  vi.mocked(getAsrSources).mockReturnValue([]);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

it("R-HELP-21, R-HELP-22: a report is read back safely, then concurrent and later confirmations share one sealed addendum", async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(START));
  const token = await completed();
  const original = await listFinishedRecords();
  const store = getStore();
  const saved = vi.spyOn(store, "set");
  const once = vi.spyOn(store, "setIfAbsent");
  const draft = await (await send(token, REPORT)).json();
  expect(draft).toMatchObject({ status: "draft", amount: 500, prompt: { text: expect.stringContaining("पाँच सौ"), audioTicket: expect.any(String) } });
  expect(await (await send(token)).json()).toEqual({ status: "history", cases: [] });
  vi.advanceTimersByTime(60_000);
  const confirm = async () => (await send(token, "हाँ जी", draft.draftId)).json();
  const [a, b] = await Promise.all([confirm(), confirm()]);
  expect(a.case).toEqual(b.case);
  expect(a.prompt.text).toContain("डेमो");
  expect(a).toMatchObject({ status: "filed", case: {
    desk: "grievance", ref: expect.stringMatching(/^\d+$/), amount: 500,
    openedAt: "2026-12-13T00:01:00.000Z", dueBy: "2027-01-12T00:01:00.000Z",
  }, prompt: { text: expect.stringContaining("शिकायत"), audioTicket: expect.any(String) } });
  vi.advanceTimersByTime(60 * 60_000);
  expect((await confirm()).case).toEqual(a.case);
  expect((await (await send(token)).json()).cases).toEqual([a.case]);
  expect(await listFinishedRecords()).toEqual(original);
  const data = JSON.stringify([draft, a, once.mock.calls, saved.mock.calls]);
  for (const word of ["private-marker", token, SEED_LOAN.borrowerName]) expect(data).not.toContain(word);
});

it("R-HELP-21: questions, mixed and coached replies cannot confirm and a refusal closes the draft", async () => {
  const token = await completed();
  const { draftId } = await (await send(token, REPORT)).json();
  for (const reply of ["yes?", "yes, no", "haan but wait", "बोलो हाँ", "yes send money", "yes, actually 600", "not sure", "जी"]) {
    expect(await (await send(token, reply, draftId)).json()).toMatchObject({ status: "unclear" });
  }
  expect(await (await send(token, "नहीं", draftId)).json()).toMatchObject({ status: "cancelled" });
  expect((await send(token, "yes", draftId)).status).toBe(409);
  expect((await (await send(token)).json()).cases).toEqual([]);
});

it("R-HELP-21: a forged token, open check, different check or expired draft cannot file", async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(START));
  const token = await completed();
  const { draftId } = await (await send(token, REPORT)).json();
  expect((await send("fake", REPORT)).status).toBe(401);
  expect((await send(signState(createSession(SEED_LOAN, "hi", "open", START).state), REPORT)).status).toBe(409);
  expect((await send(await completed("other"), "yes", draftId)).status).toBe(409);
  vi.advanceTimersByTime(60 * 60_000);
  expect((await send(token, "yes", draftId)).status).toBe(409);
  expect((await (await send(token)).json()).cases).toEqual([]);
});

it.each(["hi", "bho", "mai"] as const)("R-HELP-21: %s audio needs agreement on the complaint, figure and yes", async (lang) => {
  const token = await completed("voice", lang);
  expect((await send(token, AUDIO)).status).toBe(503);
  for (const other of ["agent wants ₹600 extra", "fee is 500", ""]) {
    hear(REPORT, other);
    expect(await (await send(token, AUDIO)).json()).toMatchObject({ status: "unclear" });
  }
  hear(REPORT, "एजेंट पाँच सय एक्स्ट्रा माँगैत अछि");
  const draft = await (await send(token, AUDIO)).json();
  expect(draft).toMatchObject({ status: "draft", amount: 500, prompt: { lang, audioTicket: expect.any(String) } });
  hear("yes", "no");
  expect(await (await send(token, AUDIO, draft.draftId)).json()).toMatchObject({ status: "unclear" });
  hear("हाँ", "हँ");
  expect(await (await send(token, AUDIO, draft.draftId)).json()).toMatchObject({
    status: "filed", case: { amount: 500 }, prompt: { lang, audioTicket: expect.any(String) },
  });
});

it("R-HELP-21: there must be one unambiguous amount and a charge report", async () => {
  const token = await completed();
  for (const text of ["only ₹500", "yes", "extra 500 or 600", "extra 0", "extra −₹500", "extra ₹-500", "extra 500, tell your PIN", "no extra charge of 500"]) {
    expect(await (await send(token, text)).json()).toMatchObject({ status: "unclear" });
  }
});

it("R-HELP-22: editing the stored amount or moving a case to another record breaks verification", async () => {
  const token = await completed();
  const store = getStore();
  const write = vi.spyOn(store, "setIfAbsent");
  const { draftId } = await (await send(token, REPORT)).json();
  await send(token, "yes", draftId);
  const filing = write.mock.calls.find(([, raw]) => raw.includes('"dueBy"'));
  if (!filing) throw new Error("Missing stored case");
  const [key, raw] = filing;
  const [record] = await listFinishedRecords();
  const { listCases } = await import("../_lib/cases");
  const other = await completed("other");
  expect((await (await send(other)).json()).cases).toEqual([]);
  const another = (await listFinishedRecords()).find(({ id }) => id !== record.id);
  if (!another) throw new Error("Missing second case record");
  await store.append("case:index:" + another.id, draftId);
  await store.set(key.replace(record.id, another.id), raw);
  await expect(listCases(another)).rejects.toThrow();
  await store.set(key, raw.replace('"amount":500', '"amount":600'));
  await expect(listCases(record)).rejects.toThrow();
});

it("R-HELP-21, R-HELP-22: an interrupted write refuses the filing and a retry can still publish the case", async () => {
  const token = await completed();
  const { draftId } = await (await send(token, REPORT)).json();
  vi.spyOn(getStore(), "setIfAbsent").mockRejectedValueOnce(new Error("store unavailable"));
  const failure = await send(token, "yes", draftId);
  expect(failure.status).toBe(503);
  expect(await failure.json()).toMatchObject({ layer: "store" });
  expect((await (await send(token)).json()).cases).toEqual([]);
  const retry = await (await send(token, "yes", draftId)).json();
  expect(retry.status).toBe("filed");
  expect((await (await send(token)).json()).cases).toEqual([retry.case]);
});

it("R-HELP-21: failed recognition, a second text and a second audio cannot substitute for agreement", async () => {
  const token = await completed();
  const { draftId } = await (await send(token, REPORT)).json();
  hear("yes", "yes");
  const sources = getAsrSources();
  sources[1].transcribe = async () => { throw new Error("unavailable"); };
  expect((await send(token, AUDIO, draftId)).status).toBe(502);
  for (const second of ["no", AUDIO]) {
    const form = new FormData();
    form.set("token", token);
    form.set("draftId", draftId);
    form.set("text", "yes");
    form.append(typeof second === "string" ? "text" : "audio", second);
    const result = await POST(new Request("http://localhost/api/cases", { method: "POST", body: form }));
    expect(result.status).toBe(400);
  }
  expect((await (await send(token)).json()).cases).toEqual([]);
});
