<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Samjha agent rules

Samjha is a voice check at the moment a loan is signed: the borrower says each term back in her own words before the loan is released. One Next.js app, and a separate worker process for phone calls. The voice model speaks; the server grades and decides.

This file is the entry point for coding agents. A folder with its own `AGENTS.md` adds rules for that folder; read it before editing there.

## Commands

| Task | Command |
|---|---|
| Run the app | `npm run dev` (port 3000; the `samjha` entry in `.claude/launch.json`) |
| Before you finish any change | `npm run check` (lint, typecheck, tests, evals, in that order) |
| Whose files you changed | `npm run lane` (fails when a lane branch touches another lane's files) |
| Is this checkout ready to work in | `npm run doctor` (Node, hooks, branch, lane, distance from `main`, keys by name) |
| One test file | `npx vitest run src/core/grader.test.ts` |
| End to end, against a running app | `node scripts/e2e.mjs http://127.0.0.1:3000` |
| No keys, as CI runs it | `docker compose up` |
| Real voice clips through the judge, counts only (T1) | `npm run eval:voices [folder]`: clips in git-ignored `evals/real-voices/`, named `<fact>.<lang>.<verdict>.<anything>.<ext>`, e.g. `instalment.hi.pass.speaker1.webm`. Prints and writes counts only, to real-voices-scorecard.md in `evals/`. Paid. |
| A whole phone call with no keys | `npm run tel:sim` (the worker: `npm run tel:worker`; see `src/telephony/AGENTS.md`) |
| Start and check the finale stage | `npm run stage:start` and `npm run stage:ready` (see `docs/local-deploy.md`) |

`npm run eval:audio`, `npm run eval:voices`, `npm run audio:render`, `npm run art:render`, `npm run tel:notice`, `npm run tel:closings`, `npx tsx scripts/render-need-audio.ts`, `npx tsx scripts/tel-loan-clips.ts` (gold and bank phone clips) and `npx tsx scripts/render-loan-audio.ts` (the gold and bank loans' clips) call paid APIs with real keys. Run them only when asked.

## Where things live

| Path | Holds |
|---|---|
| `src/core/` | Pure logic: number parser, grader, session reducer, ledger, guard, script. |
| `src/providers/` | Speech, meaning and voice adapters. Server only. |
| `src/app/api/` | Routes. The server is the judge of every answer. |
| `src/agent/` | The browser side of the voice conversation. It is product code, not a coding agent. |
| `src/telephony/` | The phone channel: audio conversion, speech detection, call flow, the media worker. |
| `src/components/`, `src/client/` | Screens and audio playback. |
| `src/lib/` | Session token, config, API types. |
| `evals/` | Golden datasets and the runner that gates CI. |
| `specs/` | Requirements, design, task order. |
| `specs/split.md` | Who builds what for the finale, in what order: Sabari and Melvin. |
| `specs/lanes/` | One brief per lane: detail and traps. `specs/lanes.json` maps paths to lanes. |
| `docs/` | Product, decisions (`docs/adr/`), sources for every figure. Index: `docs/README.md`. |

## Order of work

Spec, eval case, code, scorecard. The steps are in `.claude/skills/spec-change/SKILL.md`.

1. Behaviour starts as an ID in `specs/requirements.md`. `R-` is built, `P-` is planned.
2. Add an eval case or test that cites the `R-` ID.
3. Make it pass.
4. Run `npm run eval` and commit the scorecard it writes.

Until the finale on 13 December 2026, `specs/finale.md` decides what is in scope. `specs/split.md` decides the order. Finish a wave before starting the next.

## Working in a lane

Two people work at once, each with their own agent. Sabari holds the Check lane, Melvin holds Phone and Record. Lanes keep them out of each other's files. People's version: `CONTRIBUTING.md`, "Working in parallel".

- Your lane is the branch prefix: `phone/`, `check/` or `record/`. If the branch has none, ask the person which lane this is before editing.
- At the start: `npm run doctor`, then read your person's next task in `specs/split.md` and your lane's brief under `specs/lanes/`.
- `specs/lanes.json` decides who owns a path: "shared" belongs to nobody, otherwise the longest matching pattern wins, and an unmatched path is free. Do not edit another lane's files; ask the person to ask that lane.
- New behaviour goes in new files. A shared file gets only the lines that register it. In a shared doc, edit only your lane's rows and sections.
- A change to a shared contract (`src/core/types.ts`, `src/lib/api-types.ts`, `src/providers/types.ts`, `src/app/api/_lib/turn-engine.ts`, the Store interface in `src/app/api/_lib/store.ts`) is its own small pull request, merged before the work that uses it.
- Take new requirement numbers only in your lane's groups; the table is in `CONTRIBUTING.md`.
- Keep pull requests small. Rebase on `main`, then regenerate the scorecards with `npm run eval`; never merge them by hand. Never force-push `main`.
- At the end: `npm run check` and `npm run lane`, fill `.github/pull_request_template.md`, tick `specs/tasks.md`.
- Work in progress and hand-offs live in the pull request description and `specs/tasks.md`, never in your own memory or notes.

## Rules

- Read `specs/requirements.md` and `specs/design.md` first. Contracts live in `src/core/types.ts`, `src/providers/types.ts`, `src/lib/api-types.ts`; do not change them without updating the spec.
- `src/core/` is pure: no network, no `process.env`, no clock reads inside reducers.
- The app must boot and complete the flow with no `.env` and no keys. A missing key selects the keyless fallback; it never throws at startup.
- Keys are server-side only. Never import a provider adapter into a client component.
- Every test and eval case cites a requirement ID (e.g. `R-GRADE-3`).
- Never edit an eval's `expect` to make it pass. Fix the code.
- Style: `for...of` over `.forEach`, no barrel files, no nested ternaries, named constants for magic numbers, top-level regex literals, no `console.log`, throw `Error` objects. Comments only for non-obvious why.
- Commits: Conventional Commits, no attribution trailers.

## Keeping the docs true

Change the doc in the same commit as the thing it describes.

| When you change | Also update |
|---|---|
| Behaviour | `specs/requirements.md`, then the test or eval that cites the ID |
| A contract type or a route's shape | `specs/design.md` |
| What is built or planned | `specs/tasks.md` and the status table in `docs/product.md` |
| A figure, price or rule quoted anywhere | `docs/pitch-sources.md`, with its source and how sure we are |
| A decision that closes off an alternative | A new file in `docs/adr/`, next number |
| A command, folder or workflow | This file, or the folder's `AGENTS.md` |

`src/specs.test.ts` fails the build when a requirement has no test, a planned ID is not scheduled, a markdown link is broken, or a doc names a file that does not exist.

## Do not read, print or commit

- `.env.local` and any `.env` file. They hold real keys. `.env.example` is safe.
- `research-notes.md` and `samjha-activity*.md` at the root. They are private and ignored by git. Do not copy from them into tracked files without asking.
- `finale-jury-notes.md` at the root. It is private and ignored by git. You may read it to prepare the finale. Do not commit it, and do not copy what it says about named people into a tracked file.
- Real borrower data, anywhere. The seed borrower is illustrative.

## Generated, never edited by hand

- `evals/scorecard.md`, `evals/scorecard.json`: written by `npm run eval`.
- `evals/audio-scorecard.md`: written by `npm run eval:audio`.
- `src/lib/audio-index.json`: written by `npm run audio:index`.
- `public/audio/`: written by `npm run audio:render`.

## Pitfalls

Add a line here when something costs you more than five minutes and the next agent would hit it too.

- `next dev` re-adds the block at the top of this file. Leave it in place and commit it.
- A new `R-` ID with no test, eval case or entry under "Checked by hand" fails `npm test`.
- A `P-` ID is planned, not built. A test or eval that cites one fails `npm test`. Rename it to `R-` when you build it.
- No provider supports Bhojpuri. Both recognisers transcribe it as Hindi, and the parser is written for that.
- Vercel deploys `main`. The hosted app had real keys on 13 December 2026, although ADR 0014 plans it keyless. The stage app and the phone worker run on a laptop (`docs/local-deploy.md`). Do not deploy or change hosted settings unless asked.
- Preview deployments on Vercel are behind sign-in, so a phone carrier cannot reach them. A call needs the production address or a tunnel.
- The eval scorecards conflict when two lanes merge. Rebase, run `npm run eval` and commit what it writes; never merge them by hand.
- `npm install` points git at `.githooks/`. The pre-commit hook refuses `.env` files and lines that look like a key or an Indian mobile number; in tests write `sk-test`.

## What an agent should remember, and where

Nothing durable lives in an agent's private memory. Put it where the next agent will read it.

| Kind of knowledge | Home |
|---|---|
| Why we chose something | `docs/adr/` |
| What is done and what is next | `specs/tasks.md` |
| Work in progress and hand-offs | The pull request description |
| A fact from outside, with its source | `docs/pitch-sources.md` |
| A trap in this codebase | "Pitfalls" above, or the folder's `AGENTS.md` |

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
