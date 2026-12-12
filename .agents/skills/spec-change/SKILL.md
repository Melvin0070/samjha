---
name: spec-change
description: Change or add behaviour in Samjha the way this repository requires - requirement ID first, then an eval case or test, then code, then the scorecard. Use for any change to grading, the guard, the session flow, a route's behaviour, or when building a planned (P-) requirement.
---

# Spec change

Work in this order. Do not write code before step 2 is done.

## 1. Requirement

Open `specs/requirements.md`.

- Changing built behaviour: edit the `R-` row. Keep its ID.
- New behaviour: add a row with the next number in its group. Use EARS phrasing ("When X, Samjha shall Y").
- Building a planned requirement: rename its `P-` ID to `R-`, move the row into the built section it belongs to, and replace the ID everywhere it appears in `specs/tasks.md`, `specs/design.md` and `docs/product.md`.

If a contract type or a route shape moves (`src/core/types.ts`, `src/providers/types.ts`, `src/lib/api-types.ts`), update `specs/design.md` in the same change.

## 2. Evidence that cites the ID

Pick one:

- Grading, number parsing, guard or red-team behaviour: one JSON line in the matching file under `evals/`. Shapes are in `evals/README.md`.
- Anything else: a test beside the code, with the ID in the test name.
- Only checkable on a real call: add the ID under "Checked by hand" in `specs/requirements.md` and say how you checked.

Run the case and watch it fail for the right reason.

## 3. Code

Make it pass. `src/core/` stays pure. Keys stay on the server. Each folder's `AGENTS.md` has its rules.

Never edit an eval's `expect` to get a pass.

## 4. Prove it

```bash
npm run lint && npm run typecheck && npm test && npm run eval
```

Commit the scorecard files the eval run rewrote. For a route change, also run `node scripts/e2e.mjs http://127.0.0.1:3000` against a running app.

## 5. Keep the docs true

- Tick or add the task in `specs/tasks.md`.
- Update the status table in `docs/product.md` if something moved from planned to built.
- If the change closes off an alternative, add a record in `docs/adr/`.

## Report

List the requirement IDs touched and paste the scorecard rows that changed, as `.github/pull_request_template.md` asks.
