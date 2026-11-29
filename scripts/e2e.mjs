// End-to-end check against a running server: node scripts/e2e.mjs [baseUrl]
// Covers R-REL-1..4, the agreement guard and the replay guard through the real HTTP routes.
import assert from "node:assert/strict";

const BASE = process.argv[2] ?? "http://localhost:3000";
const FACTS = ["cash_in_hand", "instalment", "weeks", "total", "insurance", "penalty"];
const JSON_HEADERS = { "content-type": "application/json" };

async function postJson(path, body) {
  const res = await fetch(BASE + path, { method: "POST", headers: JSON_HEADERS, body: JSON.stringify(body) });
  return { status: res.status, body: await res.json() };
}

async function turn(token, field, value) {
  const form = new FormData();
  form.set("token", token);
  form.set(field, value);
  const res = await fetch(`${BASE}/api/turn`, { method: "POST", body: form });
  return { status: res.status, body: await res.json() };
}

const start = await postJson("/api/session", { loanId: "loan-sunita-001", lang: "bho" });
assert.equal(start.status, 200);
let token = start.body.token;

const early = await postJson("/api/release", { token });
assert.equal(early.body.released, false, "release must be refused before 6/6");

const negated = await turn(token, "text", "38600 नहीं मिलेगा");
assert.equal(negated.body.lastVerdict, "fail", "a negated figure must not pass");
const replay = await turn(token, "sample", "cash_in_hand.bho.correct");
assert.equal(replay.status, 409, "a stale token must be refused");
const lost = await turn(token, "text", "38600 नहीं मिलेगा");
assert.equal(lost.status, 200, "the same answer on the same token gets its lost response again");
assert.equal(lost.body.token, negated.body.token, "and it is the response already given, not a new turn");
token = negated.body.token;

for (const fact of FACTS) {
  if (fact === "instalment") {
    const split = await turn(token, "sample", "instalment.bho.misheard");
    assert.equal(split.body.lastVerdict, "disambiguate", "recognisers that disagree must ask, not pass");
    assert.equal(split.body.view.facts[1].failures, 0, "a clarifying question is not a failure");
    token = split.body.token;
  }
  const res = await turn(token, "sample", `${fact}.bho.correct`);
  assert.equal(res.body.lastVerdict, "pass", `${fact} sample should pass`);
  token = res.body.token;
}

const released = await postJson("/api/release", { token });
assert.equal(released.body.released, true, "6/6 must release");
assert.equal(released.body.demo, true, "sample answers release only as a demonstration");
const again = await postJson("/api/release", { token });
assert.equal(again.body.released, false, "release is single-use");

process.stdout.write("e2e ok\n");
