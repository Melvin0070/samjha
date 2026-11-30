# Task breakdown (v2)

Each task lists the requirement IDs it satisfies. Ticked means built and covered by the check named.

- [x] **Spec and contracts.** `specs/requirements.md`, `specs/design.md`, `src/core/types.ts`, `src/providers/types.ts`, `src/lib/api-types.ts`. Traceability gate: `src/specs.test.ts`.
- [x] **Core (pure).** Number parser, grader, session reducer, ledger, script. (R-GRADE-*, R-FAIL-1..7, R-REC-*) Unit tests and `evals/numbers`, `grading`, `redteam`.
- [x] **Guard (pure).** Recogniser agreement, say-again turn, read-back on one source, output speech check. (R-GUARD-2..7) `src/core/guard.test.ts`, `evals/guard`.
- [x] **Server watch on the call.** A connection held for the call, signed lines handed over each turn, speech that is not those lines stopped. (R-GUARD-8) `src/core/call-watch.test.ts`, `src/app/api/_lib/signed-lines.test.ts`; checked on a real call.
- [x] **Ask Samjha.** Her question after the check, answered from her own record. (R-ASK-1..4) `src/core/script.test.ts`, `src/app/api/ask/route.test.ts`, `scripts/e2e.mjs`.
- [x] **A second loan.** Different figures, weeks and day through the same check. `src/core/session.test.ts`, `scripts/e2e.mjs`.
- [x] **Independent review.** Three read-only reviews (core, server, browser) and the fixes they led to: wrong passes in the grader, correct answers wrongly failed, token and reconnect handling, the watch locking itself on connect. `evals/grading.jsonl` (`gr-review-*`), `src/core/*.test.ts`, `src/agent/live-voice.test.ts`.
- [x] **Server.** Two recognisers in parallel in `/api/turn`; `/api/realtime` exchanges the WebRTC offer; demonstration release. (R-GUARD-1, R-REL-*, R-RUN-4) `scripts/e2e.mjs`, `src/agent/boundary.test.ts`.
- [x] **Browser agent.** WebRTC voice, answer clipping from the microphone's loudness, early cut of stray speech, interruption, hold-to-talk fallback, silence nudge, reconnect. (R-VOICE-7..9, R-GUARD-7, R-FAIL-2, R-FAIL-8..9) `src/agent/onset.test.ts`, `src/core/guard.test.ts`.
  - [x] Connection, "never answer on its own" and verbatim speech checked against the real model.
  - [ ] Clipping, interruption and echo checked with a real speaker on a phone.
- [x] **Audio eval.** Committed clips through both real recognisers, guard and grader. (R-GUARD-2) `npm run eval:audio`, `evals/audio-scorecard.md`.
- [x] **Recorded conversations.** Two stories with committed audio, graded live. (R-RUN-2)
- [x] **Run with no keys in Docker.** (R-RUN-1) `docker compose up` with no `.env` and no keys came up healthy in keyless mode and passed `scripts/e2e.mjs`; CI repeats it on every push.
- [ ] **Three real users finish unaided.** Round 2 brief: "a few real users should finish the task unaided".
- [ ] **Submission.** Three-minute video, pitch deck PDF, public repo, live link.

## Full product (planned)

The rest of `docs/product.md`, in build order. Each phase cites the planned `P-` IDs it covers. When a task is built, its IDs are renamed to `R-` in `specs/requirements.md` and get tests or eval cases, so the traceability gate covers them.

### Phase A: add-on consent (next, fits the current stateless design)

- [ ] **Consent steps in the script.** For each add-on, `addon_explain` then `addon_consent`, built on the seed loan's insurance. (P-CONSENT-1, P-CONSENT-2, P-CONSENT-4) Grading and guard eval cases in Hindi, Bhojpuri and Maithili, including "I didn't choose it", a bare "haan" and a prompted "bol do haan".
- [ ] **Release holds an add-on that was not chosen.** `/api/release` refuses until a signed branch entry says it was removed. (P-CONSENT-3) Route test.
- [ ] **Recorded conversation.** A third keyless story in which she refuses the insurance, so the demo shows it without keys.

### Phase B: lender products (needs a store)

- [ ] **ADR for the store.** What moves from code and token into storage, and what stays stateless.
- [ ] **Product as data.** `Product`, `Clause`, `AddOn`, with a per-session script order and the six-fact floor. (P-LOAD-1, P-LOAD-2, P-LOAD-5)
- [ ] **Drafting and approval.** A model drafts clause lines, compliance approves them, approved lines are pre-rendered. (P-LOAD-3, P-LOAD-4)
- [ ] **Borrower profile.** (P-PICK-1)

### Phase C: identity and payout

- [ ] **`IdentityProvider` and the keyless "not checked" path.** (P-ID-1, P-ID-6, P-ID-7)
- [ ] **Server-picked frames, lip sync, random phrase.** (P-ID-2, P-ID-3, P-ID-4)
- [ ] **Officer voice enrolment through `CoachingDetector`.** (P-ID-5)
- [ ] **Payout account bound at session start.** (P-PAY-1)
- [ ] **Check-back call list and result entry.** (P-PAY-2)

### Phase D: helpline

- [ ] **Forbidden asks in the output guard.** OTP, PIN, money, payment links. (P-HELP-9) This comes first because it costs little and every later step relies on it.
- [ ] **SIP phone line into the same guarded call.** (P-HELP-1, P-HELP-2)
- [ ] **Cases: intent, read-back, signed entry, grievance-desk adapter.** (P-HELP-3, P-HELP-4, P-HELP-5, P-HELP-6, P-HELP-7, P-HELP-8)

### Phase E: compliance view

- [ ] **Branch and product counts over stored records, each record verifiable.** (P-COMP-1, P-COMP-2, P-CONSENT-5)

### Still open from Round 2

- [ ] Streaming recognition.
- [ ] Replay protection across instances.
- [ ] Native-speaker review for each new language.
