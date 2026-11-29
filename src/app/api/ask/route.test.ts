import { describe, expect, it } from "vitest";
import { SEED_LOAN } from "@/core/loan";
import { createSession } from "@/core/session";
import type { AskResponse } from "@/lib/api-types";
import { signState } from "@/lib/token";
import { POST } from "./route";

const TS = "2026-11-29T00:00:00.000Z";

function session() {
  const { state } = createSession(SEED_LOAN, "hi", "ask-test", TS);
  return { state, token: signState(state) };
}

function ask(fields: Record<string, string>): Promise<Response> {
  const form = new FormData();
  for (const [name, value] of Object.entries(fields)) {
    form.set(name, value);
  }
  return POST(new Request("http://localhost/api/ask", { method: "POST", body: form }));
}

describe("POST /api/ask", () => {
  it("R-ASK-2: a charge that is not in her record is refused from the record", async () => {
    const { token } = session();
    const res = await ask({ token, text: "एजेंट पाँच सौ एक्स्ट्रा माँग रहा है, सही है?" });
    expect(res.status).toBe(200);
    const body = (await res.json()) as AskResponse;
    expect(body.topic).toBe("extra_charge");
    expect(body.answer.text).toContain("आठ सौ सत्तर");
    expect(body.answer.freedom).toBe("verbatim");
  });

  it("R-ASK-4: asking returns no token and leaves the session as it was", async () => {
    const { token } = session();
    const res = await ask({ token, text: "बीमा क्या है?" });
    const body = (await res.json()) as AskResponse & { token?: string };
    expect(body.token).toBeUndefined();
    expect(body.topic).toBe("insurance");
    // The same token still works: nothing was advanced behind it.
    expect((await ask({ token, text: "देर हुई तो कितना लगेगा?" })).status).toBe(200);
  });

  it("R-ASK-4: an empty question is asked again rather than answered", async () => {
    const { token } = session();
    const body = (await (await ask({ token, text: "   " })).json()) as AskResponse;
    expect(body.topic).toBe("unclear");
  });

  it("R-ASK-1: a forged or missing token is refused, and so is a request with no question", async () => {
    expect((await ask({ token: "forged.token", text: "बीमा क्या है?" })).status).toBe(401);
    expect((await ask({ text: "बीमा क्या है?" })).status).toBe(401);
    expect((await ask({ token: session().token })).status).toBe(400);
  });
});
