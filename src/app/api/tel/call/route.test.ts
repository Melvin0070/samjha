import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSession } from "@/core/session";
import { SEED_LOAN } from "@/core/loan";
import { ledgerHead } from "@/core/ledger";

const WORKER = "https://worker.example";
const KEY = "sk-test-app";

async function load() {
  vi.resetModules();
  const route = await import("./route");
  const { signState } = await import("@/lib/token");
  return { ...route, signState };
}

const post = (body: unknown): Request => new Request("http://app.test/api/tel/call", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

describe("/api/tel/call", () => {
  const fetched: { url: string; init: RequestInit }[] = [];

  beforeEach(() => {
    fetched.length = 0;
    vi.stubEnv("MOCK", "1");
    vi.stubGlobal("fetch", (url: string, init: RequestInit) => {
      fetched.push({ url, init });
      return Promise.resolve(Response.json(url.endsWith("/tel/call") ? { ref: "ref-000001" } : { state: "on", turns: [] }));
    });
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("R-TEL-15: with no worker set the app says a call cannot be asked for, and asks for none", async () => {
    const { GET, POST, signState } = await load();
    expect(await (await GET(new Request("http://app.test/api/tel/call"))).json()).toEqual({ available: false });
    const token = signState(createSession(SEED_LOAN, "hi", "session-r1", "2026-12-13T04:00:00.000Z").state);
    const answer = await POST(post({ token }));
    expect(answer.status).toBe(503);
    expect(await answer.json()).toEqual({ error: "key not set", layer: "phone" });
    expect(fetched).toHaveLength(0);
  });

  it("R-TEL-15: a call is asked for only with a session this server signed, and the worker is told the session and never a number", async () => {
    vi.stubEnv("TEL_WORKER_URL", `${WORKER}/`);
    vi.stubEnv("TEL_WORKER_KEY", KEY);
    const { GET, POST, signState } = await load();
    expect(await (await GET(new Request("http://app.test/api/tel/call"))).json()).toEqual({ available: true });
    expect((await POST(post({ token: "forged" }))).status).toBe(401);
    expect((await POST(post({ to: "anything" }))).status).toBe(401);
    expect(fetched).toHaveLength(0);
    const { state } = createSession(SEED_LOAN, "bho", "session-r2", "2026-12-13T04:00:00.000Z");
    const answer = await POST(post({ token: signState(state), to: "anything" }));
    expect(await answer.json()).toEqual({ ref: "ref-000001" });
    expect(fetched[0].url).toBe(`${WORKER}/tel/call`);
    expect((fetched[0].init.headers as Record<string, string>).authorization).toBe(`Bearer ${KEY}`);
    expect(JSON.parse(fetched[0].init.body as string)).toEqual({ sessionId: "session-r2", lang: "bho", ledgerHead: ledgerHead(state.ledger), loanId: SEED_LOAN.id });
  });

  it("R-TEL-22, R-TEL-23: the app may ask for the signing check, or for the insurance to be taken off after a call, and nothing else", async () => {
    vi.stubEnv("TEL_WORKER_URL", WORKER);
    vi.stubEnv("TEL_WORKER_KEY", KEY);
    const { POST, signState } = await load();
    const { state } = createSession(SEED_LOAN, "hi", "session-r3", "2026-12-13T04:00:00.000Z");
    const token = signState(state);
    expect((await POST(post({ token, flow: "anything" }))).status).toBe(400);
    expect((await POST(post({ token, revise: "../tel/hangup" }))).status).toBe(404);
    expect(fetched).toHaveLength(0);
    await POST(post({ token, flow: "signing" }));
    expect(JSON.parse(fetched[0].init.body as string)).toMatchObject({ sessionId: "session-r3", flow: "signing" });
    await POST(post({ token, revise: "ref-000001" }));
    expect(JSON.parse(fetched[1].init.body as string)).toMatchObject({ sessionId: "session-r3", revise: "ref-000001" });
  });

  it("R-TEL-19: the officer's view is relayed from the worker for a well-formed reference only", async () => {
    vi.stubEnv("TEL_WORKER_URL", WORKER);
    vi.stubEnv("TEL_WORKER_KEY", KEY);
    const { GET } = await load();
    expect(await (await GET(new Request("http://app.test/api/tel/call?ref=ref-000001"))).json()).toEqual({ state: "on", turns: [] });
    expect(fetched[0].url).toBe(`${WORKER}/tel/call/ref-000001`);
    expect((await GET(new Request("http://app.test/api/tel/call?ref=../x"))).status).toBe(404);
    expect(fetched).toHaveLength(1);
  });
});
