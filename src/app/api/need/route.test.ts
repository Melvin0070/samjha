import { afterEach, describe, expect, it, vi } from "vitest";
import * as registry from "@/providers/registry";
import type { AsrProvider } from "@/providers/types";
import { GET, POST } from "./route";
import type { NeedHeard, NeedQuestions } from "./route";

function answer(fields: Record<string, string | Blob>): Promise<Response> {
  const form = new FormData();
  for (const [name, value] of Object.entries(fields)) form.set(name, value);
  return POST(new Request("http://localhost/api/need", { method: "POST", body: form }));
}

const heardAs = (...texts: string[]) =>
  vi.spyOn(registry, "getAsrSources").mockReturnValue(
    texts.map((text, i) => ({ id: `fake-${i}`, transcribe: () => Promise.resolve({ text, provider: `fake-${i}` }) }) as unknown as AsrProvider),
  );

const clip = () => new Blob([new Uint8Array(4000)], { type: "audio/wav" });

afterEach(() => vi.restoreAllMocks());

describe("application questions", () => {
  it("R-NEED-8: the four questions are asked in her language, in order", async () => {
    const res = await GET(new Request("http://localhost/api/need?lang=bho&loan=loan-sunita-001"));
    const body = (await res.json()) as NeedQuestions;
    expect(body.questions.map((q) => q.question)).toEqual(["purpose", "amount", "user", "repayer"]);
    for (const { prompt } of body.questions) {
      expect(prompt.lang).toBe("bho");
      expect(prompt.audioUrl ?? prompt.audioTicket).toBeTruthy();
    }
    expect((await GET(new Request("http://localhost/api/need?lang=en"))).status).toBe(400);
  });

  it("R-NEED-8: her words are handed back as she said them, with no verdict and no token", async () => {
    const body = (await (await answer({ lang: "hi", question: "purpose", text: "  पुराना  कर्ज चुकाने के लिए " })).json()) as NeedHeard;
    expect(body).toEqual({ heard: "पुराना कर्ज चुकाने के लिए", amount: null, again: false });
  });

  it("R-NEED-8: an amount the recognisers hear differently is asked again", async () => {
    heardAs("तीस हज़ार", "बीस हज़ार");
    const split = (await (await answer({ lang: "hi", question: "amount", audio: clip() })).json()) as NeedHeard;
    expect(split).toMatchObject({ amount: null, again: true });
    heardAs("तीस हज़ार", "30000");
    const agreed = (await (await answer({ lang: "hi", question: "amount", audio: clip() })).json()) as NeedHeard;
    expect(agreed).toMatchObject({ amount: 30000, again: false });
  });

  it("R-NEED-8: a figure the signing check would refuse is asked again, not kept", async () => {
    for (const text of ["ढाई", "डेढ़", "99999999999999999999", "0"]) {
      const body = (await (await answer({ lang: "hi", question: "amount", text })).json()) as NeedHeard;
      expect(body, text).toMatchObject({ amount: null, again: true });
    }
  });

  it("R-NEED-8: with no speech key a spoken answer is refused by name, and a typed one still works", async () => {
    heardAs();
    const res = await answer({ lang: "hi", question: "user", audio: clip() });
    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({ error: "key not set", layer: "asr" });
    expect((await answer({ lang: "hi", question: "user", text: "मैं खुद" })).status).toBe(200);
    expect((await answer({ lang: "hi", question: "weather", text: "x" })).status).toBe(400);
  });
});
