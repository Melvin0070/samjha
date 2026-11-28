# Task breakdown

Each task lists the requirement IDs it satisfies. Tick when merged.

- [x] **Spec and contracts.** `specs/requirements.md`, `specs/design.md`, `src/core/types.ts`, `src/providers/types.ts`, `src/lib/api-types.ts`. (all)
- [ ] **Core.** Pure TypeScript, no network.
  - [ ] Number parser: Hindi, Bhojpuri, Maithili, Devanagari digits, English, fractions, shorthand. (R-GRADE-1)
  - [ ] Deterministic grader, `rulesMeaning`, `combine`. (R-GRADE-2..8, R-FAIL-1, R-FAIL-3)
  - [ ] Session reducer with all failure handling. (R-FAIL-1..7, R-REL-1, R-REL-3)
  - [ ] Hash-chained ledger and verifier. (R-REC-1, R-REC-2)
  - [ ] Script lines in three languages, number words, sample answers. (R-VOICE-2..6, R-RUN-2)
- [ ] **Providers and API.**
  - [ ] ASR, TTS, meaning and coaching adapters and registry with keyless fallbacks. (R-RUN-2, R-RUN-3, R-RUN-4)
  - [ ] Token signing and verification. (R-FAIL-7, R-REL-2)
  - [ ] Routes: session, turn, samples, release, tts, health. (R-FAIL-7, R-REL-2, R-RUN-3)
- [ ] **UI.**
  - [ ] Officer setup, borrower session with hold-to-talk, result screen. (R-VOICE-1, R-VOICE-4, R-REL-1)
  - [ ] Officer notes: "Move away from group", "Needs branch review", coaching flag. (R-FAIL-2, R-FAIL-4, R-FAIL-6)
  - [ ] "key not set" badges. (R-RUN-3)
  - [ ] Ask Samjha Q&A. (R-FAIL-5)
- [ ] **Evals.** Datasets, runner, scorecard, thresholds. (R-GRADE-1..8, R-FAIL-2..4)
  - [x] `numbers`, `grading`, `redteam` JSONL.
  - [x] `evals/run.ts`, scorecard output, CI gate.
  - [ ] Core passes all gates.
- [ ] **Docker and CI.**
  - [x] Multi-stage Dockerfile, compose without `.env`. (R-RUN-1)
  - [x] CI: lint, typecheck, test, eval, container smoke test, gitleaks, CodeQL, Dependabot.
  - [ ] Container boots to the main screen with no keys, verified on amd64 and arm64. (R-RUN-1)
- [ ] **Red team.** Spoken injection, yes/no, near-miss, swaps, dumps, coaching, officer voice, odd input. (R-GRADE-7, R-GRADE-8, R-FAIL-4, R-FAIL-7)
  - [x] `evals/redteam.jsonl`.
  - [ ] Manual pass on the live app with the sample answers.
- [ ] **Deploy.** Public URL with `SESSION_SECRET` set and keys server-side only. (R-RUN-4, R-REL-2)
  - [ ] Repository public, README and licence in place.
