import { beforeAll, describe, expect, it, vi } from "vitest";
import type { TurnInput } from "@/client/api";
import { sampleId } from "@/core/samples";
import { FACT_ORDER } from "@/core/types";
import type { FactId } from "@/core/types";
import type { ReleaseResponse, SessionResponse, TurnResponse } from "@/lib/api-types";
import { verifyToken } from "@/lib/token";
import { newKey, seal, unseal } from "./offline-crypto";
import { askingFact, type HeldAnswer, sendHeld } from "./offline-sync";

let sessionRoute: typeof import("@/app/api/session/route");
let turnRoute: typeof import("@/app/api/turn/route");
let releaseRoute: typeof import("@/app/api/release/route");

beforeAll(async () => {
  vi.resetModules();
  sessionRoute = await import("@/app/api/session/route");
  turnRoute = await import("@/app/api/turn/route");
  releaseRoute = await import("@/app/api/release/route");
});

async function start(): Promise<SessionResponse> {
  const res = await sessionRoute.POST(
    new Request("http://localhost/api/session", { method: "POST", body: JSON.stringify({ lang: "hi" }) }),
  );
  return (await res.json()) as SessionResponse;
}

/** The real `/api/turn` route, as the phone posts to it when the signal returns. */
function poster(first: string) {
  let token = first;
  return async (input: TurnInput): Promise<TurnResponse | null> => {
    const form = new FormData();
    form.set("token", token);
    if (input.kind === "sample") form.set("sample", input.id);
    if (input.heldAt) form.set("heldAt", input.heldAt);
    const res = await turnRoute.POST(new Request("http://localhost/api/turn", { method: "POST", body: form }));
    if (!res.ok) return null;
    const body = (await res.json()) as TurnResponse;
    token = body.token;
    return body;
  };
}

async function release(token: string): Promise<ReleaseResponse> {
  const res = await releaseRoute.POST(
    new Request("http://localhost/api/release", { method: "POST", body: JSON.stringify({ token }) }),
  );
  return (await res.json()) as ReleaseResponse;
}

async function hold(key: CryptoKey, sessionId: string, facts: [FactId, string][]): Promise<HeldAnswer[]> {
  const items: HeldAnswer[] = [];
  for (const [index, [factId, kind]] of facts.entries()) {
    const input: TurnInput = { kind: "sample", id: kind };
    items.push({ id: index, sessionId, factId, sealed: await seal(key, input) });
  }
  return items;
}

describe("answers held with no signal", () => {
  it("R-OFF-5: graded held answers carry their held time in the signed session and never block release", async () => {
    const session = await start();
    const key = await newKey();
    const items = await hold(key, session.view.id, FACT_ORDER.map((f) => [f, sampleId(f, "hi", "correct")]));
    items[0].heldAt = "2026-12-13T00:01:00.000Z";
    items[1].heldAt = "not-a-time";
    const result = await sendHeld(items, {
      view: session.view, open: (item) => unseal(key, item.sealed), post: poster(session.token), forget: async () => {},
    });
    const token = result.last?.token ?? "";
    const held = verifyToken(token)?.offlineHeld ?? [];
    expect(held.map((entry) => entry.factId)).toEqual([...FACT_ORDER]);
    expect(held[0].heldAt).toBe("2026-12-13T00:01:00.000Z");
    expect(held[1].heldAt).toBe("unknown");
    expect(held[2].heldAt).toBe("unknown");
    expect(held.every((entry) => Number.isFinite(Date.parse(entry.gradedAt)))).toBe(true);
    expect((await release(token)).released).toBe(true);
  });

  it("R-OFF-5: a held time cannot clear a wrong answer", async () => {
    const session = await start();
    const key = await newKey();
    const [item] = await hold(key, session.view.id, [[FACT_ORDER[0], sampleId(FACT_ORDER[0], "hi", "wrong")]]);
    item.heldAt = "2026-12-13T00:01:00.000Z";
    const result = await sendHeld([item], {
      view: session.view, open: (held) => unseal(key, held.sealed), post: poster(session.token), forget: async () => {},
    });
    expect(result.last?.view.facts[0].status).not.toBe("passed");
    expect((await release(result.last?.token ?? "")).released).toBe(false);
  });

  it("R-OFF-4: seals her answer under a key no script can read, and opens it again", async () => {
    const key = await newKey();
    expect(key.extractable).toBe(false);
    await expect(crypto.subtle.exportKey("raw", key)).rejects.toThrow();
    const clip = new Blob([new Uint8Array([1, 2, 3, 250])], { type: "audio/webm" });
    const sealed = await seal(key, { kind: "audio", blob: clip, overSamjha: true });
    const opened = await unseal(key, sealed);
    expect(opened.kind).toBe("audio");
    if (opened.kind !== "audio") return;
    expect(opened.overSamjha).toBe(true);
    expect(opened.blob.type).toBe("audio/webm");
    expect([...new Uint8Array(await opened.blob.arrayBuffer())]).toEqual([1, 2, 3, 250]);
    const text = await seal(key, { kind: "text", text: "अड़तीस हज़ार छह सौ" });
    expect(new TextDecoder().decode(text.data)).not.toContain("अड़तीस");
    await expect(unseal(await newKey(), text)).rejects.toThrow();
  });

  it("R-OFF-2: the loan stays locked until the server grades the held answers, in order", async () => {
    const session = await start();
    const key = await newKey();
    const items = await hold(
      key,
      session.view.id,
      FACT_ORDER.map((f) => [f, sampleId(f, "hi", "correct")]),
    );
    expect((await release(session.token)).released).toBe(false);

    const forgotten: number[] = [];
    const result = await sendHeld(items, {
      view: session.view,
      open: (item) => unseal(key, item.sealed),
      post: poster(session.token),
      forget: async (id) => {
        forgotten.push(id);
      },
    });
    expect(result.graded).toBe(FACT_ORDER.length);
    expect(forgotten).toEqual(items.map((item) => item.id));
    expect(result.last?.view.status).toBe("passed");
  });

  it("R-OFF-2: an answer held after a miss is dropped, and that fact is asked again with signal", async () => {
    const session = await start();
    const key = await newKey();
    const [first, second] = FACT_ORDER;
    const items = await hold(key, session.view.id, [
      [first, sampleId(first, "hi", "wrong")],
      [second, sampleId(second, "hi", "correct")],
    ]);
    const result = await sendHeld(items, {
      view: session.view,
      open: (item) => unseal(key, item.sealed),
      post: poster(session.token),
      forget: async () => undefined,
    });
    expect(result).toMatchObject({ graded: 1, superseded: 1, waiting: 0 });
    expect(result.last && askingFact(result.last.view)).toBe(first);
  });

  it("R-OFF-4: an answer the server never received stays on the phone", async () => {
    const session = await start();
    const key = await newKey();
    const items = await hold(key, session.view.id, [[FACT_ORDER[0], sampleId(FACT_ORDER[0], "hi", "correct")]]);
    const forgotten: number[] = [];
    const result = await sendHeld(items, {
      view: session.view,
      open: (item) => unseal(key, item.sealed),
      post: async () => null,
      forget: async (id) => {
        forgotten.push(id);
      },
    });
    expect(result.waiting).toBe(1);
    expect(forgotten).toEqual([]);
  });
});

async function loadWorker(): Promise<{ rangeOf(header: string, size: number): { start: number; end: number } | null }> {
  const { readFile } = await import("node:fs/promises");
  const vm = await import("node:vm");
  const source = await readFile(new URL("../../public/sw.js", import.meta.url), "utf8");
  const context = vm.createContext({
    URL,
    self: { location: { href: "http://localhost/sw.js?v=t" }, addEventListener: () => undefined },
  });
  vm.runInContext(source, context);
  return context as never;
}

describe("the service worker", () => {
  it("R-OFF-1: cuts the byte range a media element asks for from a cached line", async () => {
    const { rangeOf } = await loadWorker();
    const plain = (header: string, size: number) => JSON.parse(JSON.stringify(rangeOf(header, size))) as unknown;
    expect(plain("bytes=0-1", 10)).toEqual({ start: 0, end: 1 });
    expect(plain("bytes=0-", 10)).toEqual({ start: 0, end: 9 });
    expect(plain("bytes=4-99", 10)).toEqual({ start: 4, end: 9 });
    expect(plain("bytes=-3", 10)).toEqual({ start: 7, end: 9 });
    expect(rangeOf("bytes=10-", 10)).toBeNull();
    expect(rangeOf("bytes=5-2", 10)).toBeNull();
    expect(rangeOf("bytes=0-1,4-5", 10)).toBeNull();
  });

  it("R-OFF-1: never answers /api from a cache, and names its cache by build", async () => {
    const { readFile } = await import("node:fs/promises");
    const sw = await readFile(new URL("../../public/sw.js", import.meta.url), "utf8");
    expect(sw).toContain('url.pathname.startsWith("/api/")');
    expect(sw).toContain("searchParams.get(\"v\")");
  });
});
