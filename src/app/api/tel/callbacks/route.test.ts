import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { GET, POST } from "./route";

const WORKER_URL = "https://worker.example";
const WORKER_KEY = "sk-test-app";
const OFFICER_CODE = "sk-test-officer";
const PATH = "http://app.test/api/tel/callbacks";
const fetchWorker = vi.fn<typeof fetch>();

const request = (code: string): Request => new Request(PATH, { method: "POST", headers: { authorization: `Bearer ${code}` } });

beforeEach(() => {
  vi.stubEnv("TEL_WORKER_URL", WORKER_URL);
  vi.stubEnv("TEL_WORKER_KEY", WORKER_KEY);
  vi.stubEnv("TEL_OFFICER_CODE", OFFICER_CODE);
  fetchWorker.mockReset();
  vi.stubGlobal("fetch", fetchWorker);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("R-TEL-30: the officer route does not relay unauthenticated reads or use the worker key as officer credentials", async () => {
  expect(await GET().then((response) => response.json())).toEqual({ available: true });
  expect((await POST(new Request(PATH, { method: "POST" }))).status).toBe(401);
  expect((await POST(request(WORKER_KEY))).status).toBe(401);
  vi.stubEnv("TEL_OFFICER_CODE", WORKER_KEY);
  expect((await POST(request(WORKER_KEY))).status).toBe(404);
  vi.stubEnv("TEL_OFFICER_CODE", "");
  expect(await GET().then((response) => response.json())).toEqual({ available: false });
  expect((await POST(request(OFFICER_CODE))).status).toBe(404);
  expect(fetchWorker).not.toHaveBeenCalled();
});

it("R-TEL-30: a verified officer gets the queue through the worker with server credentials and no caching", async () => {
  const callbacks = [{ ref: "022cae56-e888-4296-89d9-19b55cb3b2e0", lang: "mai", askedAt: "2026-12-13T05:00:00.000Z" }];
  fetchWorker.mockResolvedValue(Response.json({ callbacks }));
  const response = await POST(request(OFFICER_CODE));
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(await response.json()).toEqual({ callbacks });
  expect(fetchWorker).toHaveBeenCalledExactlyOnceWith(`${WORKER_URL}/tel/callbacks`, expect.objectContaining({
    method: "GET", cache: "no-store", headers: { authorization: `Bearer ${WORKER_KEY}` },
  }));
});
