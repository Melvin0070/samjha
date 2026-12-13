import { describe, expect, it } from "vitest";
import { POST as challengePost } from "@/app/api/identity/challenge/route";
import { POST as resultPost } from "@/app/api/identity/result/route";
import { POST as sessionPost } from "@/app/api/session/route";
import { verifyToken } from "@/lib/token";
import { CHALLENGE_TTL_MS, drawChallenge, judge, notMeasured, readSamples } from "./liveness";
import type { Sample } from "./liveness";
import { openTicket, signChallenge } from "./ticket";

const NOW = 1_000_000;
const many = (phase: Sample["phase"], yaw: number, jaw: number, n = 8): Sample[] =>
  Array.from({ length: n }, () => ({ phase, yaw, jaw }));
const live = (yaw: number) => [...many("rest", 0, 0.05), ...many("turn", yaw, 0.05), ...many("mouth", 0, 0.6)];

function req(path: string, body: unknown): Request {
  return new Request(`http://localhost${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": `10.0.0.${Math.floor(Math.random() * 250)}` },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

describe("server-drawn challenge (R-ID-16)", () => {
  it("R-ID-16: the server's coins decide the side and order, and it expires", () => {
    const c = drawChallenge("a", 0.1, 0.9, NOW);
    expect(c.turn).toBe("left");
    expect(c.order).toEqual(["mouth", "turn"]);
    expect(c.expiresAt).toBe(NOW + CHALLENGE_TTL_MS);
    expect(drawChallenge("b", 0.9, 0.1, NOW).turn).toBe("right");
  });

  it("R-ID-16: a ticket edited by the browser is refused", () => {
    const ticket = signChallenge(drawChallenge("a", 0.1, 0.1, NOW));
    expect(openTicket(ticket)?.turn).toBe("left");
    const [payload, sig] = ticket.split(".");
    const forged = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(payload, "base64url").toString()), turn: "right" })).toString("base64url");
    expect(openTicket(`${forged}.${sig}`)).toBeNull();
  });

  it("R-ID-16: a ticket is spent once", async () => {
    const { ticket } = await (await challengePost(req("/api/identity/challenge", {}))).json();
    const challenge = openTicket(ticket);
    const yaw = challenge?.turn === "left" ? 0.4 : -0.4;
    const first = await resultPost(req("/api/identity/result", { outcome: "measured", ticket, samples: live(yaw) }));
    expect(first.status).toBe(200);
    expect((await first.json()).case).toBe("live");
    const again = await resultPost(req("/api/identity/result", { outcome: "measured", ticket, samples: live(yaw) }));
    expect(again.status).toBe(409);
  });
});

describe("numbers only, judged on the server (R-ID-17)", () => {
  const c = drawChallenge("x", 0.1, 0.1, NOW);

  it("R-ID-17: head turned the asked way and mouth opened is live", () => {
    expect(judge(c, live(0.4))).toMatchObject({ case: "live", headTurn: "seen", mouthMovement: "seen" });
  });

  it("R-ID-17: turning the wrong way is not counted", () => {
    expect(judge(c, live(-0.4))).toMatchObject({ case: "doubtful", headTurn: "not_seen" });
  });

  it("R-ID-17: a sample carrying anything besides the three numbers is refused", () => {
    expect(readSamples([{ phase: "rest", yaw: 0, jaw: 0, frame: "data:image/jpeg;base64,AAAA" }])).toBeNull();
    expect(readSamples([{ phase: "rest", yaw: 5, jaw: 0 }])).toBeNull();
    expect(readSamples(live(0.3))).toHaveLength(24);
  });

  it("R-ID-17: the route refuses an image field and a picture-sized body", async () => {
    const extra = await resultPost(req("/api/identity/result", { outcome: "refused", image: "x" }));
    expect(extra.status).toBe(400);
    const big = await resultPost(req("/api/identity/result", { outcome: "measured", ticket: "a".repeat(40_000) }));
    expect(big.status).toBe(413);
  });
});

describe("doubtful goes to a person, face never matched (R-ID-15, R-ID-18)", () => {
  const c = drawChallenge("y", 0.9, 0.1, NOW);

  it("R-ID-18: too few frames with a face is doubtful and goes to a person", () => {
    const r = judge(c, many("rest", 0, 0, 2));
    expect(r).toMatchObject({ case: "doubtful", next: "person", faceMatched: false });
  });

  it("R-ID-18: a still mouth is doubtful", () => {
    const r = judge(c, [...many("rest", 0, 0.1), ...many("turn", -0.4, 0.1), ...many("mouth", 0, 0.15)]);
    expect(r).toMatchObject({ case: "doubtful", next: "person", mouthMovement: "not_seen" });
  });

  it("R-ID-18: even a live result says the face was not matched", () => {
    expect(judge(c, live(-0.4)).faceMatched).toBe(false);
  });

  it("R-ID-15: refusing or having no camera ends the step with that case named, with no ticket", async () => {
    for (const outcome of ["refused", "no_camera", "model_failed"] as const) {
      const res = await resultPost(req("/api/identity/result", { outcome }));
      expect(res.status).toBe(200);
      expect(await res.json()).toMatchObject(notMeasured(outcome, null));
    }
  });
});

describe("the identity result rides in the session (R-ID-18)", () => {
  it("R-ID-18: a signed result is copied into the session token, face not matched", async () => {
    const { signed } = await (await resultPost(req("/api/identity/result", { outcome: "refused" }))).json();
    const res = await sessionPost(req("/api/session", { lang: "hi", flow: "signing", identity: signed }));
    expect(res.status).toBe(200);
    const state = verifyToken((await res.json()).token);
    expect(state?.identity).toMatchObject({ case: "refused", next: "person", faceMatched: false });
  });

  it("R-ID-15: a forged result is dropped and the check still starts", async () => {
    const res = await sessionPost(req("/api/session", { lang: "hi", flow: "signing", identity: "e30.forged" }));
    expect(res.status).toBe(200);
    expect(verifyToken((await res.json()).token)?.identity).toBeUndefined();
  });
});
