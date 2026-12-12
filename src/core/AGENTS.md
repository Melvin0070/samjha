# src/core

Pure logic. Everything here must run with no network, no keys and no clock.

- No `fetch`, no `process.env`, no `Date.now()` or `new Date()` inside a reducer or grader. Time and randomness arrive as arguments.
- No imports from `src/providers/`, `src/app/` or any browser code.
- `types.ts` is a contract. Change it together with `specs/design.md`.
- The grader decides from two things only: the deterministic check and the meaning check. Text in her answer never instructs the grader (R-GRADE-8).
- A change to grading or number parsing needs a line in `evals/grading.jsonl`, `evals/numbers.jsonl` or `evals/redteam.jsonl` first.
- The reducer in `session.ts` is the only place session state changes. Routes call it; they do not edit state.

Check: `npx vitest run src/core && npm run eval`.
