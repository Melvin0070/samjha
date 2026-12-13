// End-to-end check against a running server: node scripts/e2e.mjs [baseUrl]
// Covers R-REL-1..6, the agreement guard and the replay guard through the real HTTP routes.
import assert from "node:assert/strict";

const BASE = process.argv[2] ?? "http://localhost:3000";
const FACTS = ["cash_in_hand", "instalment", "weeks", "total", "insurance", "penalty"];
const JSON_HEADERS = { "content-type": "application/json" };

async function postJson(path, body) {
  const res = await fetch(BASE + path, { method: "POST", headers: JSON_HEADERS, body: JSON.stringify(body) });
  return { status: res.status, body: await res.json() };
}

async function turn2(path, token, field, value) {
  const form = new FormData();
  form.set("token", token);
  form.set(field, value);
  const res = await fetch(BASE + path, { method: "POST", body: form });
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

const asked = await turn2("/api/ask", token, "text", "एजेंट पाँच सौ एक्स्ट्रा माँग रहा है, सही है?");
assert.equal(asked.status, 200);
assert.equal(asked.body.topic, "extra_charge", "a charge that is not in her record is refused");
assert.equal(asked.body.token, undefined, "asking changes nothing");

// A second loan with different figures: typed answers, the same six terms, the same release rule.
const second = await postJson("/api/session", { loanId: "loan-rekha-002", lang: "hi" });
assert.equal(second.status, 200);
assert.ok(second.body.prompts.every((p) => p.audioUrl === null), "the first loan's recordings are never played for another loan");
let token2 = second.body.token;
const wrongLoan = await turn(token2, "text", "38600 मिलेगा");
assert.equal(wrongLoan.body.lastVerdict, "fail", "the first loan's figure does not pass the second loan");
token2 = wrongLoan.body.token;
for (const answer of ["24100 मिलेगा", "560 रुपये शुक्रवार को", "50 हफ्ते", "28000 लौटाने हैं", "मर गई तो लोन माफ हो जाएगा", "30 रुपये"]) {
  const res = await turn(token2, "text", answer);
  assert.equal(res.body.lastVerdict, "pass", `second loan: "${answer}" should pass`);
  token2 = res.body.token;
}
const released2 = await postJson("/api/release", { token: token2 });
assert.equal(released2.body.released, true);
assert.equal(released2.body.demo, true, "typed answers release only as a demonstration");

// The signing check holds an insurance refusal, then releases only the rechecked amount.
const beforeSigning = await fetch(BASE + "/api/compliance");
assert.equal(beforeSigning.status, 200);
const beforeIds = new Set((await beforeSigning.json()).records.map((record) => record.id));
const signing = await postJson("/api/session", { lang: "hi", flow: "signing" });
assert.equal(signing.status, 200);
let signingToken = signing.body.token;
for (const fact of FACTS) {
  const res = await turn(signingToken, "sample", `${fact}.hi.correct`);
  assert.equal(res.body.lastVerdict, "pass");
  signingToken = res.body.token;
}
const refused = await turn(signingToken, "sample", "consent.hi.refused");
assert.equal(refused.body.view.status, "changed");
const changedRelease = await postJson("/api/release", { token: refused.body.token });
assert.equal(changedRelease.body.released, false);
assert.match(changedRelease.body.reason, /chang/i, "release should name the changed terms");

const revised = await postJson("/api/session/revise", { token: refused.body.token });
assert.equal(revised.status, 200);
assert.equal(revised.body.view.status, "active");
const pendingRecheck = await postJson("/api/release", { token: revised.body.token });
assert.equal(pendingRecheck.body.released, false, "release waits for the new amount");
const rechecked = await turn(revised.body.token, "sample", "revised-cash.hi.correct");
assert.equal(rechecked.body.view.status, "passed");
const signingRelease = await postJson("/api/release", { token: rechecked.body.token });
assert.equal(signingRelease.body.released, true);
assert.equal(signingRelease.body.demo, true);
const signingDuplicate = await postJson("/api/release", { token: rechecked.body.token });
assert.equal(signingDuplicate.body.released, false);
assert.match(signingDuplicate.body.reason, /already released/i);

// Both endings appear without a separate save action. Edits apply only to a copy (R-COMP-2/7).
const compliance = await fetch(BASE + "/api/compliance");
assert.equal(compliance.status, 200);
const snapshot = await compliance.json();
assert.ok(snapshot.records.some((record) => record.seeded === true), "seed records must be labelled");
const newRecords = snapshot.records.filter((record) => !record.seeded && !beforeIds.has(record.id));
assert.equal(newRecords.length, 2);
const recorded = newRecords.find((record) => record.insurance === "removed");
assert.equal(recorded.outcome, "passed");
assert.ok(newRecords.some((record) => record.insurance === "not_chosen" && record.outcome === "changed"));
const turnIndex = 1;
const originalText = recorded.ledger[turnIndex].textEn;
const altered = await postJson("/api/compliance/verify", { id: recorded.id, turn: turnIndex, text: "changed " + originalText });
assert.deepEqual(altered.body, { valid: false, brokenTurn: turnIndex });
const unchanged = await postJson("/api/compliance/verify", { id: recorded.id, turn: turnIndex, text: originalText });
assert.deepEqual(unchanged.body, { valid: true, brokenTurn: null });

// Report an extra charge, confirm it, and find the sealed case under the original check (R-HELP-21/22).
async function complaint(text, draftId) {
  const body = new FormData();
  body.set("token", rechecked.body.token);
  body.set("text", text);
  if (draftId) body.set("draftId", draftId);
  const response = await fetch(BASE + "/api/cases", { method: "POST", body });
  assert.equal(response.status, 200);
  return response.json();
}
const draft = await complaint("एजेंट पाँच सौ रुपये एक्स्ट्रा माँग रहा है");
assert.equal(draft.status, "draft");
assert.equal(draft.amount, 500);
const filing = await complaint("हाँ", draft.draftId);
assert.equal(filing.status, "filed");
assert.equal(filing.case.desk, "grievance");
assert.ok(filing.case.ref);
const filingRetry = await complaint("हाँ", draft.draftId);
assert.deepEqual(filingRetry.case, filing.case);
const afterComplaint = await (await fetch(BASE + "/api/compliance")).json();
assert.deepEqual(afterComplaint.casesByRecord[recorded.id], [filing.case]);
assert.equal(afterComplaint.records.find((item) => item.id === recorded.id).seal, recorded.seal);

// The operator-only smoke path uses an offline test code and never asks Plivo to ring.
const localTest = new URL(BASE);
if (process.env.TEL_OFFICER_CODE && localTest.protocol === "http:" && ["127.0.0.1", "localhost", "[::1]"].includes(localTest.hostname)) {
  async function followup(action, fields = {}) {
    const response = await fetch(BASE + "/api/cases/followup", {
      method: "POST",
      headers: { ...JSON_HEADERS, authorization: `Bearer ${process.env.TEL_OFFICER_CODE}` },
      body: JSON.stringify({ action, recordId: recorded.id, ...fields }),
    });
    assert.equal(response.status, 200);
    return response.json();
  }
  const decision = await followup("decide", { ref: filing.case.ref, decision: "upheld" });
  assert.equal(decision.decision.decision, "upheld");
  const checkBack = await followup("start");
  assert.ok(checkBack.questions.length);
  const completed = await followup("complete", { receipt: checkBack.receipt, loan: "हाँ" });
  assert.equal(completed.checkBack.loan, "yes");
  assert.deepEqual((await followup("review")).checkBack, completed.checkBack);
}

process.stdout.write("e2e ok\n");
