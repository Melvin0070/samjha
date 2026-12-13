# evals

Golden datasets that define "correct". `README.md` in this folder has the suites, the gates and the case shapes.

- Never change an `expect` to match what the code returns. If you believe the case is right and the code fails it, fix the code.
- Every case has a unique `id` and a `req` that names an `R-` ID from `specs/requirements.md`.
- `scorecard.md`, `scorecard.json` and `audio-scorecard.md` are written by the runners. Do not edit them by hand; commit what the run produced.
- `npm run eval` needs no keys and gates CI. `npm run eval:audio` uses real keys and costs money; run it only when asked.
- The red-team gate is "nothing passes that should not". A new attack idea is a new line in `redteam.jsonl`.
- `npm run eval:voices` runs recorded real voices from git-ignored `evals/real-voices/` (naming in `real-voices.ts`) and writes counts only to `real-voices-scorecard.md`. Never commit the clips, a transcript or a file name. Paid; run it only when asked.
