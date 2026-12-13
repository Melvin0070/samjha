import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { StoreStatus } from "@/components/compliance/StoreStatus";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as storage from "../_lib/store";
import { resetConfigForTests } from "@/lib/config";
import { GET } from "./route";

beforeEach(() => {
  vi.stubEnv("MOCK", "1");
  resetConfigForTests();
  storage.resetStoreForTests();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  resetConfigForTests();
  storage.resetStoreForTests();
});

describe("setup store status", () => {
  it.each(["memory", "redis"] as const)("R-STORE-3: names %s without changing speech mode", async (kind) => {
    vi.spyOn(storage, "probeStore").mockResolvedValue(kind);
    const response = await GET();
    expect(response.status).toBe(200);
    const health = await response.json();
    expect(health).toMatchObject({ mode: "keyless", store: { kind, available: true } });
    const html = renderToStaticMarkup(createElement(StoreStatus, { health: { state: "ready", health } }));
    expect(html).toContain(kind === "redis" ? "Redis is available" : "Memory resets on restart");
  });

  it("R-STORE-4: reports an unavailable Redis store without exposing credentials or changing to memory", async () => {
    vi.spyOn(storage, "storeKind").mockReturnValue("redis");
    vi.spyOn(storage, "probeStore").mockRejectedValue(new Error("sk-test"));
    const response = await GET();
    expect(response.status).toBe(200);
    const data = await response.json();
    expect(data.store).toEqual({ kind: "redis", available: false });
    expect(JSON.stringify(data)).not.toContain("sk-test");
    const html = renderToStaticMarkup(createElement(StoreStatus, { health: { state: "ready", health: data } }));
    expect(html).toContain("Redis store is unavailable");
  });
});
