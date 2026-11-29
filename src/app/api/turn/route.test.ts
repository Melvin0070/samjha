import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { TurnResponse } from "@/lib/api-types";

type Network = "down" | "chatty";

const LONG_ANSWER_REPEATS = 400;
const MAX_STORED_CHARS = 300;
const INSURANCE_PARAPHRASE = "अगर मुझे कुछ हो गया तो बाकी कर्ज़ बीमा वाले भर देंगे, घर वालों को नहीं देना पड़ेगा";

let network: Network = "down";
let route: typeof import("./route");
let sessionRoute: typeof import("../session/route");

// Keys are set so the model providers are chosen; the network under them is faked, so nothing leaves the test.
async function fakeFetch(input: RequestInfo | URL): Promise<Response> {
  const url = String(input);
  const isAsr = url.includes("speech-to-text") || url.includes("transcriptions");
  if (network === "chatty" && isAsr) {
    const text = "मुझे अड़तीस हज़ार छह सौ मिलेंगे और ".repeat(LONG_ANSWER_REPEATS);
    return Response.json(url.includes("speech-to-text") ? { transcript: text } : { text });
  }
  return new Response("down", { status: 500 });
}

beforeAll(async () => {
  vi.stubEnv("OPENAI_API_KEY", "sk-test");
  vi.stubEnv("SARVAM_API_KEY", "test");
  vi.stubEnv("SPEECH_GUARD", "off");
  vi.stubEnv("MOCK", "");
  vi.stubGlobal("fetch", fakeFetch);
  vi.resetModules();
  route = await import("./route");
  sessionRoute = await import("../session/route");
});

afterAll(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

async function start(): Promise<string> {
  const res = await sessionRoute.POST(
    new Request("http://localhost/api/session", { method: "POST", body: JSON.stringify({ lang: "hi" }) }),
  );
  return ((await res.json()) as { token: string }).token;
}

async function turn(token: string, field: string, value: string | Blob): Promise<TurnResponse> {
  const form = new FormData();
  form.set("token", token);
  form.set(field, value);
  const res = await route.POST(new Request("http://localhost/api/turn", { method: "POST", body: form }));
  expect(res.status).toBe(200);
  return (await res.json()) as TurnResponse;
}

describe("POST /api/turn", () => {
  it("R-FAIL-10: a meaning check that fails fast is asked again, not counted against her", async () => {
    network = "down";
    let token = await start();
    for (const fact of ["cash_in_hand", "instalment", "weeks", "total"]) {
      token = (await turn(token, "sample", `${fact}.hi.correct`)).token;
    }
    const res = await turn(token, "text", INSURANCE_PARAPHRASE);
    expect(res.lastVerdict).not.toBe("fail");
    expect(res.view.facts[4]?.failures).toBe(0);
  });

  it("R-FAIL-11: a long heard answer is stored capped, so the token stays usable", async () => {
    network = "chatty";
    const token = await start();
    const res = await turn(token, "audio", new Blob([new Uint8Array(1000)], { type: "audio/webm" }));
    const answers = res.view.ledger.filter((entry) => entry.speaker === "borrower");
    expect(answers.at(-1)?.textOrig.length).toBeLessThanOrEqual(MAX_STORED_CHARS);
  });
});
