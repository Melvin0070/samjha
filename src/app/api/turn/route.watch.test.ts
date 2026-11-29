import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { RealtimeResponse, TurnResponse } from "@/lib/api-types";

// The server's watch on the call (R-GUARD-8) with the network faked: the voice
// API's call endpoint answers from here, and its WebSocket is a fake that
// echoes session updates to every connection on the same call, as the real one does.

const CALL_ID = "call_new";
const CALL_OPEN_DELAY_MS = 40;
const SOCKET_OPEN_DELAY_MS = 2;
const SLOW_ECHO_MS = 300;
const SETTLE_MS = 30;
const MID_HAND_OVER_MS = 100;

let echoDelayMs = 1;

class FakeSocket extends EventTarget {
  static readonly OPEN = 1;
  static sockets: FakeSocket[] = [];
  readyState = 0;
  readonly sent: { type?: string; session?: { instructions?: string } }[] = [];
  readonly url: string;

  constructor(url: string) {
    super();
    this.url = url;
    FakeSocket.sockets.push(this);
    setTimeout(() => {
      if (this.readyState === 0) {
        this.readyState = FakeSocket.OPEN;
        this.dispatchEvent(new Event("open"));
      }
    }, SOCKET_OPEN_DELAY_MS);
  }

  send(data: string): void {
    const event = JSON.parse(data) as FakeSocket["sent"][number];
    this.sent.push(event);
    if (event.type === "session.update") {
      const instructions = event.session?.instructions ?? "";
      setTimeout(() => {
        for (const peer of FakeSocket.sockets) {
          if (peer.url === this.url && peer.readyState === FakeSocket.OPEN) {
            peer.emit({ type: "session.updated", session: { instructions } });
          }
        }
      }, echoDelayMs);
    }
  }

  emit(event: Record<string, unknown>): void {
    this.dispatchEvent(new MessageEvent("message", { data: JSON.stringify(event) }));
  }

  close(): void {
    if (this.readyState !== 3) {
      this.readyState = 3;
      this.dispatchEvent(new Event("close"));
    }
  }
}

async function fakeFetch(input: RequestInfo | URL): Promise<Response> {
  if (String(input).endsWith("/v1/realtime/calls")) {
    await new Promise((resolve) => setTimeout(resolve, CALL_OPEN_DELAY_MS));
    return new Response("v=0 answer", { headers: { location: `/v1/realtime/calls/${CALL_ID}` } });
  }
  return new Response("down", { status: 500 });
}

vi.mock("next/server", () => ({
  after: (work: () => unknown) => {
    void work();
  },
}));

let route: typeof import("./route");
let sessionRoute: typeof import("../session/route");
let realtimeRoute: typeof import("../realtime/route");
let token: typeof import("@/lib/token");

beforeAll(async () => {
  vi.stubEnv("OPENAI_API_KEY", "sk-test");
  vi.stubEnv("SARVAM_API_KEY", "test");
  vi.stubEnv("SESSION_SECRET", "test-secret");
  vi.stubEnv("SPEECH_GUARD", "");
  vi.stubEnv("MOCK", "");
  vi.stubGlobal("fetch", fakeFetch);
  vi.stubGlobal("WebSocket", FakeSocket);
  vi.resetModules();
  route = await import("./route");
  sessionRoute = await import("../session/route");
  realtimeRoute = await import("../realtime/route");
  token = await import("@/lib/token");
});

afterAll(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

beforeEach(() => {
  echoDelayMs = 1;
});

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function start(): Promise<string> {
  const res = await sessionRoute.POST(
    new Request("http://localhost/api/session", { method: "POST", body: JSON.stringify({ lang: "hi" }) }),
  );
  return ((await res.json()) as { token: string }).token;
}

function postTurn(sessionToken: string, sample: string): Promise<Response> {
  const form = new FormData();
  form.set("token", sessionToken);
  form.set("sample", sample);
  return route.POST(new Request("http://localhost/api/turn", { method: "POST", body: form }));
}

async function turn(sessionToken: string, sample: string): Promise<TurnResponse> {
  const res = await postTurn(sessionToken, sample);
  expect(res.status).toBe(200);
  return (await res.json()) as TurnResponse;
}

function connect(sessionToken: string): Promise<Response> {
  return realtimeRoute.POST(
    new Request("http://localhost/api/realtime", {
      method: "POST",
      body: JSON.stringify({ token: sessionToken, sdp: "v=0 offer" }),
    }),
  );
}

describe("the server's watch on the call", () => {
  it("R-GUARD-8: after a restart no watch exists here, so the turn says the browser checks the speech", async () => {
    const fresh = token.verifyToken(await start());
    expect(fresh).not.toBeNull();
    if (!fresh) {
      return;
    }
    const ghost = token.signState({ ...fresh, callId: "call_from_before", callWatchUntil: Date.now() + 60_000 });
    const res = await turn(ghost, "cash_in_hand.hi.correct");
    expect(res.speechCheck).toBe("browser");
    expect(FakeSocket.sockets.some((s) => s.url.includes("call_from_before"))).toBe(false);
  });

  it("R-GUARD-8 / R-FAIL-9: a call opened while a turn commits gets that turn's lines and the next turn's", async () => {
    const t0 = await start();
    const connecting = connect(t0);
    const first = await turn(t0, "cash_in_hand.hi.correct");
    const connected = await connecting;
    expect(connected.status).toBe(200);
    expect(((await connected.json()) as RealtimeResponse).speechCheck).toBe("server");
    await wait(SETTLE_MS);

    const watchLine = FakeSocket.sockets.find((s) => s.url.includes(CALL_ID) && s.readyState === FakeSocket.OPEN);
    expect(watchLine).toBeDefined();
    // The voice says exactly the lines that turn returned: the watch must let that stand.
    watchLine?.emit({ type: "response.created" });
    watchLine?.emit({
      type: "response.output_audio_transcript.done",
      transcript: first.prompts.map((p) => p.text).join(" "),
    });
    watchLine?.emit({ type: "response.done", response: { status: "completed" } });
    expect(watchLine?.sent.some((e) => e.type === "response.cancel")).toBe(false);

    // The browser kept the turn's token, which predates the call; the next turn still reaches it.
    const second = await turn(first.token, "instalment.hi.correct");
    expect(second.speechCheck).toBe("server");
    expect(token.verifyToken(second.token)?.callId).toBe(CALL_ID);

    // R-FAIL-9: a retry while the first request is still handing its lines over gets its response.
    echoDelayMs = SLOW_ECHO_MS;
    const original = postTurn(second.token, "weeks.hi.correct");
    await wait(MID_HAND_OVER_MS);
    const retry = await postTurn(second.token, "weeks.hi.correct");
    const replayed = await postTurn(second.token, "weeks.hi.correct");
    const other = await postTurn(second.token, "total.hi.correct");
    const firstBody = (await (await original).json()) as TurnResponse;
    expect(retry.status).toBe(200);
    expect(((await retry.json()) as TurnResponse).token).toBe(firstBody.token);
    expect(replayed.status).toBe(200);
    expect(other.status).toBe(409);
  });

  it("R-FAIL-9: the same answer sent twice at once is graded once and both get the same reply", async () => {
    const t0 = await start();
    const [a, b] = await Promise.all([postTurn(t0, "cash_in_hand.hi.correct"), postTurn(t0, "cash_in_hand.hi.correct")]);
    expect(a.status).toBe(200);
    expect(b.status).toBe(200);
    expect(((await a.json()) as TurnResponse).token).toBe(((await b.json()) as TurnResponse).token);
  });
});
