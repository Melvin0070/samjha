# Task breakdown (v2)

Each task lists the requirement IDs it satisfies. Ticked means built and covered by the check named.

- [x] **Spec and contracts.** `specs/requirements.md`, `specs/design.md`, `src/core/types.ts`, `src/providers/types.ts`, `src/lib/api-types.ts`. Traceability gate: `src/specs.test.ts`.
- [x] **Core (pure).** Number parser, grader, session reducer, ledger, script. (R-GRADE-*, R-FAIL-1..7, R-REC-*) Unit tests and `evals/numbers`, `grading`, `redteam`.
- [x] **Guard (pure).** Recogniser agreement, say-again turn, read-back on one source, output speech check. (R-GUARD-2..7) `src/core/guard.test.ts`, `evals/guard`.
- [x] **Server watch on the call.** A connection held for the call, signed lines handed over each turn, speech that is not those lines stopped. (R-GUARD-8) `src/core/call-watch.test.ts`, `src/app/api/_lib/signed-lines.test.ts`; checked on a real call.
- [x] **Ask Samjha.** Her question after the check, answered from her own record. (R-ASK-1..4) `src/core/script.test.ts`, `src/app/api/ask/route.test.ts`, `scripts/e2e.mjs`.
- [x] **Try to break it.** `/break`: a mentor's answer through the shared engine, step by step, with one-tap red-team attacks; signs and releases nothing. (R-GUARD-11, split S8) `src/app/api/break/route.test.ts`.
- [x] **A second loan.** Different figures, weeks and day through the same check. `src/core/session.test.ts`, `scripts/e2e.mjs`.
- [x] **Loans and facts as data (finale items 3 and 8, S10).** A monthly gold loan and a monthly bank loan with a changing rate and a guarantor, picked on the first screen, run the whole check with no new check logic: clauses with a kind, their lines and concept words are data, at most ten facts. (R-FACT-13, R-FACT-14) `src/core/check-facts.test.ts`.
- [x] **Independent review.** Three read-only reviews (core, server, browser) and the fixes they led to: wrong passes in the grader, correct answers wrongly failed, token and reconnect handling, the watch locking itself on connect. `evals/grading.jsonl` (`gr-review-*`), `src/core/*.test.ts`, `src/agent/live-voice.test.ts`.
- [x] **Server.** Two recognisers in parallel in `/api/turn`; `/api/realtime` exchanges the WebRTC offer; demonstration release. (R-GUARD-1, R-REL-*, R-RUN-4) `scripts/e2e.mjs`, `src/agent/boundary.test.ts`.
- [x] **Browser agent.** WebRTC voice, answer clipping from the microphone's loudness, early cut of stray speech, interruption, hold-to-talk fallback, silence nudge, reconnect. (R-VOICE-7..9, R-GUARD-7, R-FAIL-2, R-FAIL-8..9) `src/agent/onset.test.ts`, `src/core/guard.test.ts`.
  - [x] Connection, "never answer on its own" and verbatim speech checked against the real model.
  - [ ] Clipping, interruption and echo checked with a real speaker on a phone.
- [x] **Audio eval.** Committed clips through both real recognisers, guard and grader. (R-GUARD-2) `npm run eval:audio`, `evals/audio-scorecard.md`.
- [x] **Recorded conversations.** Three stories with committed audio, graded live. (R-RUN-2, R-RUN-10)
- [x] **Run with no keys in Docker.** (R-RUN-1) `docker compose up` with no `.env` and no keys came up healthy in keyless mode and passed `scripts/e2e.mjs`; CI repeats it on every push.
- [ ] **Submission.** Three-minute video, pitch deck PDF, public repo, live link.

## Finale build (13 December 2026)

What each item must do to count as finished, the gates for the whole app, and what is left out are in `specs/finale.md`. That page is the finish line. **Who does what, and in what order, is in [split.md](split.md).** The list below says what each item is; where it gives an order, the split wins.

Decided on 7 December 2026: the finale continues this build, and the demo tells one story, a woman in a Bihar loan group with a field officer. Seven things are to be real in the app. All seven are in scope: on 7 December the team dropped the cut lines. The numbers name the items and are not a ranking.

1. **Add-on consent and a changed loan.** She refuses the insurance and the loan releases without it. (Phase A)
2. **Need, and the household total.** The four opening questions, the amount question at signing, the total said back. (Phase B2, first task)
3. **A second loan type through the same check.** A gold loan as data, with no new check logic. (Phase B, "Fact kinds")
4. **Helpline that opens cases.** A spoken complaint becomes a case with a reference number, a desk and a 30-day date. (Phase D)
5. **Compliance view by branch.** Outcomes, add-ons not chosen and coaching flags over stored records. (Phase E)
6. **Camera identity.** A liveness check, mouth movement and the random phrase, measured on the phone. The face is shown as not matched (ADRs 0012 and 0013). (Phase C)
7. **Private check by phone.** A real call over Plivo, away from the officer, as a live audio stream into our own worker (ADRs 0011 and 0013). The check itself runs on a call today; the private questions do not. (Phase T, then Phase D)

A second wave was brought into scope the same day. Each item starts when the first-wave item before it in its lane is merged.

8. **A bank loan through the same check.** A seeded rural bank term loan with a changing rate, a guarantor and bundled insurance, as data only. (Phase B, "Fact kinds")
9. **Reach by phone.** She calls Samjha's number and hears her loan; a decided case and the 30-day check-back are calls to her. (Phase D, and "Check-back" in Phase C)
10. **The lender's side.** Loans as stored data, a loan loaded from a document or photo and confirmed by a named person, drafted lines approved by compliance, borrower and payout picked, roles from a list. (Phase B)
11. **Checks with no signal.** A browser prototype: recorded lines, answers held on the phone, graded when the network returns. (Phase B2, "No signal")
12. **Identity cases.** No camera, and a check she runs alone on her own phone. (Phase C)

Two small things support the first three items in front of a jury of investors, operators and a journalist. The check shows its own elapsed time when it ends, because the five-minute claim is not measured (timing is available in the compliance view under R-COMP-6). The refusal story also runs as a recorded conversation with no network, in case the venue's connection fails (Phase A, third task).

Items 4, 5 and 9 need the store. Its decision record is `docs/adr/0009-a-shared-store-on-upstash-redis.md`: Upstash Redis, in memory when there is no key. Sessions stay marked as demonstrations (R-REL-4): speech is processed outside India until Phase F.

## Full product (planned)

The rest of `docs/product.md`, in build order. Each phase cites the planned `P-` IDs it covers. When a task is built, its IDs are renamed to `R-` in `specs/requirements.md` and get tests or eval cases, so the traceability gate covers them.

### Phase T: the phone channel (`docs/adr/0011-the-phone-channel-on-plivo-with-our-own-orchestrator.md`)

The order and the "done when" lines are in `specs/lanes/phone.md` and under item 7 of `specs/finale.md`.

- [x] **One judge for every channel.** Answer grading moved into one engine that the app and a call both use; an answer on a call is recorded as her voice. (R-TEL-1, R-TEL-5) `src/app/api/_lib/turn-engine.test.ts`, `src/core/session.test.ts`
- [x] **Phone audio.** μ-law and resampling, the speech detector, and phone-grade clips of every line and sample answer. (R-TEL-2, R-TEL-3, R-TEL-4) `src/telephony/audio.test.ts`, `src/telephony/vad.test.ts`, `src/telephony/clips.test.ts`
- [x] **The carrier's side.** Plivo's V3 signature checked against Plivo's own fixtures, a single-use stream ticket, the answer XML and the stream's messages. (R-TEL-6, R-TEL-8) `src/telephony/signature.test.ts`
- [x] **The check on a call.** The pure call flow: turns, interruption, overlap, silence, keys, hang-up. (R-TEL-7, R-TEL-9, R-TEL-10, R-TEL-11, R-TEL-12, R-TEL-17) `src/telephony/sim.test.ts`
- [x] **Play a simulated phone call in the browser.** Open `/demo` for the labelled Hindi call and its graded turns. It works with no keys. (R-TEL-28, M10 in `specs/split.md`)
- [x] **A simulated call with no keys.** The same flow and engine over committed clips: `npm run tel:sim`. (R-TEL-18) `src/telephony/sim.test.ts`
- [x] **A call that picks up where it dropped.** State saved before each line; a new stream goes on at the same question. (R-TEL-13) `src/telephony/sim.test.ts`
- [x] **The media worker.** One Node process that answers the webhooks and holds the stream, tested over a real socket by a pretend carrier: `npm run tel:worker`. (R-TEL-6, R-TEL-17, R-TEL-18) `src/telephony/worker.test.ts`
- [x] **What a request to ring a phone may contain.** (R-TEL-20) `src/telephony/outbound.test.ts`
- [x] **A real call, heard by a person.** On 13 December 2026 a call to the test phone passed all six terms by voice, through the worker behind a tunnel. What it showed is in `src/telephony/AGENTS.md`, "Seen on real calls".
- [ ] **Stage phone rehearsal (M7).** Inbound and outbound calls passed the six terms. A deliberate stream cut reattached and live interruption was observed. The revised-amount call and keys 0, 1 and 2 remain to verify. See [real call evidence](../src/telephony/AGENTS.md#seen-on-real-calls).
- [ ] **A home for the worker.** It ran on a laptop behind a temporary tunnel. An always-on host in India, and the number's own answer address pointed at it so that calls *to* the number reach Samjha. Needs the account owner's word.
- [x] **The first line of a call.** A recorded notice in each language that this is a machine, a demonstration, and that zero reaches a person; `npm run tel:notice` renders it. (R-TEL-16)
- [x] **The callback promise.** Two streams that never open end the call with the person line and a kept request. (R-TEL-21)
- [x] **Lines with no dead air, and a latency figure.** Phone clips lose their leading silence; `npm run tel:latency` times a turn. (R-TEL-3)
- [x] **The signing check on a call.** The insurance question after the six terms, and after a refusal a second call for the revised amount, asked for by the branch in the app: `npm run tel:sim -- hi signing`. Every closing line has a recording. The signing choice was heard on a real call. The full refusal and revised-amount path is still verified in simulation. (R-TEL-22, R-TEL-23) `src/telephony/signing-call.test.ts`, `src/telephony/clips.test.ts`
- [x] **Use the same recorded voice at the phone insurance question.** Convert the approved Sarvam signing recordings for the phone worker. (R-TEL-31)
- [x] **Ask understanding questions on signing calls.** Use the shared questions and converted Sarvam recordings in Hindi, Bhojpuri and Maithili. Automated playback covers keypad repeats, reconnect, refusal and the revised cost. Native-speaker review and live stage timing remain. (R-TEL-32)
- [x] **Phone-format prompts for stated need and loan clauses.** Convert the shared non-private need lines and the gold and bank clause explanations and questions. This prepares the audio for the phone handoff. (R-TEL-33)
- [x] **A call runs the gold or bank loan.** The officer's call carries the session's loan id, the worker's `TEL_LOAN` sets it for a test call, clauses are asked in order from their phone clips, and the record releases. The call opens on `boundLoan`, and every line of a gold or bank call has a recorded phone clip (`scripts/tel-loan-clips.ts`). (R-TEL-35)
- [ ] **Play and record each line when the stream fails.** After the finale. (P-TEL-14)
- [x] **Calls from the app.** The setup screen rings the demonstration phone for a session, within limits and with proof kept, and shows each graded turn as the call goes. (R-TEL-15, R-TEL-19)
- [x] **Save finished phone checks.** In addition to reconnect state, the phone worker saves a sealed compliance record at each call ending. Repeated carrier hang-ups do not duplicate it. (R-REC-3, R-REC-4, M5 in `specs/split.md`)
- [x] **Inbound demonstration and officer callback queue.** Play the seed terms on inbound calls without a teach-back and keep one request when she presses zero. The private check questions still depend on S9. (R-TEL-29, R-TEL-30, part of M9 in `specs/split.md`)
- [x] **Call limits and stalled calls.** Refused attempts preserve outbound capacity, inbound calls have a bounded admission, and a worker that cannot recover a revised call ends it silently. A wall-clock watchdog ends stalled calls, and a brief cue plays while grading audio. (R-TEL-15, R-TEL-23, R-TEL-25–27, M2 in `specs/split.md`)
- [ ] **The app and the worker on the hosted site.** `TEL_WORKER_URL` and `TEL_WORKER_KEY` are not set on Vercel, so the hosted app shows no call panel. Needs the worker's home first, and the account owner's word.

### Live check reliability

- [x] **Off-script turns.** Repeat, pause and playback acknowledgement do not count. Explicit read-back replies, English negation, rates and code-mixed figures are covered by new grading and red-team cases. Bound repeated uncounted signing turns. (R-FAIL-3, R-FAIL-12, R-FAIL-13, R-GRADE-1, R-GRADE-3, R-GRADE-4)
- [x] **The judge at work (finale S4).** The officer's side shows both speakers in English, each recogniser's reading, the verdict with the grader's reason, and the time each step took. The check's elapsed time shows live and on the result screen. Her screen no longer shows the readings. (R-VOICE-11, R-VOICE-12) `src/components/judge.test.ts`, `src/app/api/turn/route.test.ts`
- [x] **No dead ends (finale S5).** The six-term check is bounded like a signing check; with no voice key any loan starts on typed answers; a refused microphone opens the officer panel with one button to it; a microphone prompt left unanswered for 15 seconds does the same, and a late allow is released; a route that throws logs its cause, masked. The one-tap move to hold-to-talk or a recording is S3's. (R-FAIL-14, R-FAIL-15, R-GUARD-12) `src/core/session.test.ts`, `src/app/api/_lib/guard.test.ts`, `src/agent/mic-permission.test.ts`

### Landing page (check lane)

- [x] **The app moved to `/demo`, a placeholder landing page at `/`.** Every figure on the landing page is read from the seed loan in `src/core/loan.ts`. `src/app/demo/page.tsx`, `src/components/landing/Landing.tsx`.
- [x] **Landing page redesign.** Interactive signing preview with a recorded prompt, a click-to-play film, and a link to `/demo`. (R-VOICE-15) `src/components/landing/landing.test.ts`.

### Phase A: add-on consent

- [ ] **Consent steps in the script.** The seed loan's insurance is built as a signing demonstration, in the recording and on a call (R-CONSENT-8..10). On the live microphone since S3 (R-VOICE-13, R-VOICE-14). Left: any add-on as data. For each add-on, `addon_explain` then `addon_consent`, built on the seed loan's insurance. (P-CONSENT-1, P-CONSENT-2, P-CONSENT-4) Grading and guard eval cases in Hindi, Bhojpuri and Maithili, including "I didn't choose it", a bare "haan" and a prompted "bol do haan".
- [x] **Save finished app checks.** Store a sealed, privacy-filtered record for each committed terminal result, including the insurance refusal and the revised check. Phone registration is tracked in Phase T. (R-REC-3, R-REC-4)
- [x] **Shared store and setup status.** Use Upstash when configured, and name memory or Redis on setup and stage readiness. Refuse actions on a configured store failure. Memory release claims survive unrelated cache eviction. (R-STORE-3, R-STORE-4, R-STORE-5, M3 in `specs/split.md`)
- [x] **Release once through the selected store.** Changed and declined signing checks each have a named refusal. The keyless end-to-end check refuses, revises, rechecks and releases once. (R-REL-5, R-REL-6, M4 in `specs/split.md`)
- [x] **Release and seal checks with required clauses.** The release route checks the exact ordered loan facts and requires a pass on each. The sealed record includes the permitted clause facts. The keyless end-to-end check covers the seeded gold and bank loans. (R-REL-2, R-REC-3)
- [x] **Verify the exact released signing demonstration.** The server can match Sunita's sealed app record to the winning release claim, including after an insurance revision. This is the record prerequisite for the private call. (R-REL-7, part of M9 in `specs/split.md`)
- [ ] **Release holds an add-on that was not chosen.** `/api/release` already refuses every outcome but passed. The signing demonstration names the refusal reason (R-REL-6). Left: the general add-on policy. (P-CONSENT-3)
- [ ] **Deducted and required add-ons.** The consent question names the rupees deducted from her loan; an add-on the lender requires is said to be required, open to any provider, and recorded as required. (P-CONSENT-6, P-CONSENT-7) Script and grading eval cases.
- [x] **Recorded conversation.** Third keyless story: synthetic insurance refusal and revised cash answer. (R-RUN-10) `src/app/api/session/refusal-replay.test.ts`

- [ ] **Changed and declined outcomes.** Built for the signing demonstration (R-OUT-9, R-OUT-10), on the live microphone since S3. She refuses the add-on or declines, and the session ends as changed or declined, not as a failure. (P-OUT-1, P-OUT-3) Session tests and a route test that only `passed` releases.
- [x] **Check the loan sums before a token is issued.** (R-FACT-4) `src/app/api/session/signing.test.ts`
- [x] **Signing demo: explicit insurance choice and refusal, branch revision, and explicit decline.** (R-CONSENT-8, R-CONSENT-9, R-CONSENT-10, R-OUT-9, R-OUT-10) `src/core/signing.test.ts`, `src/app/api/session/signing.test.ts`
- [x] **One shared yes, no or unclear reader for closed questions, for the read-back and for M8 and M9.** (R-CONSENT-11) `src/core/yes-no.test.ts`
- [x] **Her insurance choice in her own words, read back when one recogniser hears it, with a consent eval set.** (R-CONSENT-12, R-CONSENT-13) `src/core/signing.test.ts`, `evals/consent.jsonl`
- [ ] **Live signing capture.** Integrate local segmentation, interruption and hold-to-talk with issued playback. Verify on Android with a headset before using it on stage.
- [x] **Cost in rupees as a separate teach-back fact.** Asked after the total in the signing check, told again after a revision. (R-FACT-5)
- [x] **Questions that test understanding.** What if, why and why not, with an explanation that answers the mistake she made. On with `understanding: true` on a signing session; wording is a draft for native review (T2). (R-FACT-6, R-FACT-8, R-FACT-9, R-FACT-10, R-FACT-11)
- [ ] **More misunderstandings answered.** Weekly taken as monthly, family pays after death. (P-FACT-12)

### Phase B: any loan as typed facts (needs a store)

- [x] **ADR for the store.** What moves from code and token into storage, and what stays stateless. `docs/adr/0009-a-shared-store-on-upstash-redis.md`
- [x] **Store seam.** One server-only interface and the in-memory adapter; the Redis adapter attaches behind it. (R-STORE-1, R-STORE-2) `src/app/api/_lib/store.test.ts`
- [ ] **Product as data.** `Product`, `Clause`, `AddOn`, with a per-session script order and the six-fact floor. (P-LOAD-1, P-LOAD-2, P-LOAD-5)
- [ ] **Fact kinds.** `FactKind` on every clause, the grader chosen by kind, the ten-fact cap. A third seeded loan of a different type (gold) through the same check with no new check logic. (P-FACT-1, P-FACT-2, P-FACT-3, R-FACT-6)
- [ ] **Drafting and approval.** A model drafts clause lines, compliance approves them, approved lines are pre-rendered. (P-LOAD-3, P-LOAD-4, P-MODE-7)
- [ ] **Where terms come from.** A loader interface with four sources: lender system, document, photo, spoken. Staff pick a loan and never type a figure; a file or photo is read and confirmed by a named person; spoken terms are unverified. The source is written to the record. (P-LOAD-6, P-LOAD-7, P-LOAD-8, P-LOAD-9)
- [x] **Review the illustrative sanction letter.** Show candidate figures alongside the supplied synthetic image and require a named confirmation with valid sums. Enable photo extraction only on the local stage with the officer code. The reviewed draft does not start a check. (R-LOAD-15, part of M11 in `specs/split.md`)
- [x] **Lender clause approval, payout binding and terms at release.** Each clause is spoken only under a compliance approval of its exact wording (versioned, hashed); unapproved clauses are held back and block release; the payout account is bound into the signed session and release refuses a change; signed terms are compared with the confirmed document or the lender's loan at release. (R-LOAD-16, R-LOAD-17, R-LOAD-18, part of M11)
- [ ] **Checks on loaded terms.** Floor and sums before a check, unapproved clauses held back, terms compared again at release, the day's loans fetched before a meeting, other loans from the lender's records. (P-LOAD-10, P-LOAD-11, P-LOAD-12, P-LOAD-13, P-LOAD-14)
- [ ] **Borrower profile.** (P-PICK-1)

### Phase B2: need, the remaining outcomes and modes

- [x] **Need and private check, shared logic.** Questions, lines and readers in `src/core/need.ts` for the app and the phone. (R-NEED-7)
- [x] **Four need questions on a screen.** Asked or typed before the live check, skippable, never graded. (R-NEED-8, R-NEED-9) `src/app/api/need/route.test.ts`, `src/components/flow/steps.test.ts`
- [x] **Need questions without a button.** The four questions listen and move on by themselves, with tap-to-speak and typing kept. Echo and room noise on a real microphone are not tested yet. (R-NEED-10) `src/components/flow/need-run.test.ts`
- [x] **Amount at signing.** A stated need on `POST /api/session` asks which amount she wants when the loan is larger; the lower one ends the check changed; someone else repaying is recorded and she is told she owes; the voice may never judge whether she can afford it. (R-NEED-2, R-NEED-4, R-NEED-5)
- [ ] **Application questions and household total.** The four questions asked before sanction and kept by the lender (they are asked at signing today, R-NEED-8), and the private check in person after release, on screens. Core lines and readers exist (R-NEED-7). (P-NEED-1, P-NEED-3, P-NEED-6)
- [ ] **Changed terms re-checked.** A fresh session asks only the changed facts. (P-OUT-2)
- [ ] **Disputed fact, blocking question, pause, could not run.** (P-OUT-4, P-OUT-5, P-OUT-6, P-OUT-7)
- [ ] **Urgent, repeat, group and liable-person checks.** (P-MODE-1, P-MODE-2, P-MODE-3, P-MODE-4, P-MODE-6)
- [ ] **Headset privacy and the five-minute signing check.** (P-PRIV-1, P-PRIV-2, P-MODE-8)
- [ ] **Loan turned down by the lender.** (P-OUT-8)
- [x] **Checks with no signal: record on the device, grade later.** (R-OFF-1, R-OFF-2, R-OFF-4) In the recorded check; `public/sw.js`, `src/client/offline-*.ts`.
- [x] **Offline record flag.** The sealed record and compliance view flag answers held offline, with when held and when graded. (R-OFF-5)
- [ ] **No signal, the rest.** An offline miss not counted towards three misses. (P-OFF-3)
- [ ] **Rounded totals.** Amends R-GRADE-3; grading eval cases in three languages. (P-MODE-5)

### Phase C: identity and payout

- [ ] **`IdentityProvider` and the keyless "not checked" path.** (P-ID-1, P-ID-6, P-ID-7)
- [ ] **Server-picked frames, lip sync, random phrase.** (P-ID-2, P-ID-3, P-ID-4)
- [x] **Camera liveness on the phone for the finale.** Announced and refusable, server-drawn head turn and mouth opening measured on the device, numbers only, doubtful to a person, face not matched. `src/identity/`, `/api/identity/challenge`, `/api/identity/result` (R-ID-15, R-ID-16, R-ID-17, R-ID-18)
- [x] **Seal and show the camera outcome.** Compliance shows camera status and counts identity referrals separately. The sealed summary omits the challenge and measurements. (R-REC-5)
- [ ] **Liveness in the officer-run check.** One check before the first graded answer, read by the server. (P-ID-14)
- [ ] **Officer voice enrolment through `CoachingDetector`.** (P-ID-5)
- [ ] **One voice throughout, and the lender's reference only.** (P-ID-8, P-ID-9)
- [ ] **Identity by case: no camera, alone on her phone.** (P-ID-10, P-ID-11)
- [ ] **Face comparison only under the lender's identity rules.** (P-ID-13)
- [ ] **Payout account bound at session start.** (P-PAY-1)
- [ ] **Check-back call list and result entry.** (P-PAY-2)

### Phase D: helpline

- [ ] **Never asks for money, never changes her loan, never calls about repayment.** The output guard refuses the words today (R-GUARD-9, R-GUARD-10). Left: the rule on why a call may be placed. (P-HELP-9)
- [ ] **The helpline on a call.** Her questions and cases over the phone channel of Phase T. (P-HELP-1, P-HELP-2)
- [x] **File and seal a demonstration extra-charge complaint.** Read back the amount, require a clear yes, and give the reference, desk and due date. Compliance shows the sealed addendum. (R-HELP-21, R-HELP-22, M8 in `specs/split.md`)
- [ ] **Cases: intent, read-back, signed entry, grievance-desk adapter.** (P-HELP-3, P-HELP-4, P-HELP-5, P-HELP-6, P-HELP-7, P-HELP-8)
- [ ] **Voice receipt and caller identity, with no stored voice print.** (P-CALL-1, P-ID-12, P-SAFE-2, P-SAFE-4)
- [ ] **Her questions over every approved clause, required-or-not, and comparison with no advice.** (P-ASK-5, P-ASK-6, P-ASK-7)
- [x] **Demonstration case decision and manual check-back.** Seal a human decision and offer notification on the configured test phone. The operator starts a check-back and records the reported answers. (R-HELP-23, R-PAY-6, M12 in `specs/split.md`)
- [ ] **Case routing by kind, desk reminders, decisions told to her.** (P-HELP-14, P-HELP-16, P-HELP-17)
- [ ] **Call permission at signing and the closed list of contacts Samjha may start.** (P-CALL-6, P-HELP-15)
- [ ] **Private check inside the three-day free exit, by phone or in person.** (P-CALL-2, P-CALL-3, P-CALL-4, P-CALL-5, P-CALL-7)
- [ ] **Payment check, closing figure, closure, nominee.** (P-HELP-10, P-HELP-11, P-HELP-12, P-HELP-13)
- [ ] **Her own description of an informal loan.** (P-FACT-7)
- [ ] **Crisis hand-off, approved answers to threats and money demands, waiver questions, closure reference.** The crisis path comes before the phone line takes a real call. (P-HELP-18, P-HELP-19, P-HELP-20, P-ASK-8)

### Phase E: compliance view

- [x] **Compliance view and tamper demonstration.** Counts by branch and product, including separate gold and bank groups, median time, labelled seeded examples, and turn-by-turn seal verification on a copy. (R-COMP-2, R-COMP-6, R-COMP-7, M6 in `specs/split.md`)
- [ ] **Identity failures and add-on choice breakdown.** (P-COMP-1, P-CONSENT-5)
- [ ] **Most-missed facts and the near-identical flag.** (P-COMP-3, P-COMP-4)
- [ ] **Record scope line and no export path.** (P-SAFE-1, P-SAFE-3)
- [ ] **Every started check numbered, none deletable, attempts shown to compliance.** (P-SAFE-9, P-COMP-5)

### Phase F: before any real borrower

- [ ] **Speech and face processing hosted in India, with the region check at session start.** (P-SAFE-5)
- [ ] **Recording notice, withdrawal and retention.** (P-SAFE-6, P-SAFE-7, P-SAFE-8)
- [ ] **A lawyer's reading of the primary RBI, TRAI and data protection texts.** `docs/pitch-sources.md` records which points rest on summaries.

### Still open from Round 2

- [ ] Streaming recognition.
- [ ] Replay protection across instances.
- [ ] Native-speaker review for each new language.

### Docs and tooling

- [x] **One design system for every screen.** Painted scenes, paper panels, Onest. `docs/design/system.md`, ADR 0015.
- [x] **The signing in named steps.** Loan, her need, camera, check, release, then a page for what comes after. (R-RUN-11, R-OUT-11) `src/components/flow/`
- [x] **Landing page covers the whole product.** With what is not built in its own list. (R-VOICE-16)
- [x] **Docs audit of 13 December 2026.** The specs, the lane briefs, the status tables and the decision records were read against the code, and what disagreed was fixed.
- [ ] **Plivo's sources.** Its pages for the wire format, signatures, the call API and the India rules, and its India prices, are not in `docs/pitch-sources.md` yet.
- [ ] **The cost figures use an older meaning model.** `docs/pitch-sources.md` prices `gpt-5-mini`; the default is now the one in `src/lib/config.ts`. Work them out again before quoting a cost per check.
- [x] **Stage launcher and readiness check.** `npm run stage:start` builds the production app and starts both processes and tunnels. `npm run stage:ready` checks the stage, and `npm run doctor` names the phone variables in `.env.example`. (R-TEL-24, M1 in `specs/split.md`)
- [ ] **A committed Claude Code settings file** that denies reading the env and private note files.
- [ ] **Branch protection on `main`** that requires the checks, since a merge deploys the hosted app.
