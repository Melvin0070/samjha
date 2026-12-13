import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { expect, it, vi } from "vitest";
import { WebSocket } from "ws";
import { memoryStore, type Store } from "@/app/api/_lib/store";
import { redisStore } from "@/app/api/_lib/store-redis";
import { savedCall } from "./seal";
import { signatureV3, signedBase } from "./signature";
import { createWorker, type WorkerConfig } from "./worker";

const PUBLIC = "https://phone.test";
const SECRET = "sk-test";
const APP_KEY = "sk-test-app";
const CALL_ID = "restart-check";
const ANSWER = "/tel/answer/hi";
const NONCE = "test-nonce";
const STREAM = /<Stream[^>]*>wss:\/\/phone\.test(\/tel\/stream\/[^<]+)<\/Stream>/;

function fakeRedis() {
  const backing = memoryStore();
  const request: typeof fetch = async (_url, init) => {
    const [command, key, value, flag, argument, expiry] = JSON.parse(String(init?.body));
    switch (command) {
      case "GET": return Response.json({ result: await backing.get(key) });
      case "DEL":
        await backing.del(key);
        return Response.json({ result: 1 });
      case "SET":
        if (flag === "NX") {
          return Response.json({ result: await backing.setIfAbsent(key, value, Number(expiry) || undefined) ? "OK" : null });
        }
        await backing.set(key, value, Number(argument) || undefined);
        return Response.json({ result: "OK" });
      case "EVAL": return Response.json({ result: await backing.incr(flag, Number(argument)) });
      default: throw new Error("Unexpected mock Redis command");
    }
  };
  return () => redisStore("https://redis.test", SECRET, request);
}

async function serve(store: Store, extras: Partial<WorkerConfig> = {}) {
  const server = createWorker({ authToken: SECRET, publicUrl: PUBLIC, secret: SECRET, callKey: APP_KEY, store, ...extras });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = `127.0.0.1:${(server.address() as AddressInfo).port}`;
  return {
    address,
    close: () => new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve())),
  };
}

async function answer(address: string) {
  const form = { CallUUID: CALL_ID, Direction: "outbound" };
  const signature = signatureV3(SECRET, signedBase("POST", PUBLIC + ANSWER, form), NONCE);
  const response = await fetch("http://" + address + ANSWER, {
    method: "POST",
    headers: { "X-Plivo-Signature-V3": signature, "X-Plivo-Signature-V3-Nonce": NONCE },
    body: new URLSearchParams(form),
  });
  const stream = STREAM.exec(await response.text())?.[1];
  expect(stream).toBeTruthy();
  return stream;
}

async function hearQuestion(address: string) {
  const stream = await answer(address);
  const socket = new WebSocket(`ws://${address}${stream}`);
  socket.on("open", () => socket.send(JSON.stringify({ event: "start", start: { callId: CALL_ID, streamId: "resume-test" } })));
  socket.on("message", (wire) => {
    if (JSON.parse(wire.toString()).event === "checkpoint") socket.close();
  });
  const [code] = await once(socket, "close");
  expect(code).toBe(1005);
}

it("R-STORE-3, R-TEL-13: a worker with a fresh Redis client picks up the retained call", async () => {
  const client = fakeRedis();
  const first = await serve(client());
  try {
    await hearQuestion(first.address);
  } finally {
    await first.close();
  }
  const saved = await savedCall(client(), CALL_ID);
  expect(saved).toMatchObject({ outcome: "active", streams: 1 });
  const second = await serve(client());
  try {
    await hearQuestion(second.address);
  } finally {
    await second.close();
  }
  expect(await savedCall(client(), CALL_ID)).toMatchObject({ outcome: "active", streams: 2, session: { id: saved?.session.id } });
});

it("R-STORE-4: the worker names an unavailable store and refuses to ask the carrier to ring", async () => {
  const request: typeof fetch = () => Promise.reject(new Error("Redis is down"));
  const sendRequest = vi.fn(() => Promise.resolve(true));
  const worker = await serve(redisStore("https://redis.test", SECRET, request), {
    carrier: { authId: "MA-test", from: `+9180${"1".repeat(8)}` },
    demoPhone: `+91${"7".repeat(8)}12`,
    sendRequest,
  });
  try {
    const response = await fetch("http://" + worker.address + "/tel/call", {
      method: "POST",
      headers: { authorization: `Bearer ${APP_KEY}` },
      body: JSON.stringify({ sessionId: "test-store-down", lang: "hi", ledgerHead: "ab".repeat(32) }),
    });
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: "store unavailable", layer: "phone" });
    expect(sendRequest).not.toHaveBeenCalled();
  } finally {
    await worker.close();
  }
});
