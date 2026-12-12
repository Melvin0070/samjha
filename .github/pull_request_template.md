## What changed

## Lane

<!-- phone, check or record, or "none" for work outside the lanes. The branch name starts with the lane. -->

## Finale item and its "done when" lines

<!-- The item number from specs/finale.md. Copy each "done when" line this pull request finishes and say how it was
     shown: test, eval case, end-to-end script, or by hand (say what you did). Leave out lines it does not finish. -->

- [ ] (the line). Shown by:

## Requirement IDs touched

<!-- e.g. R-GRADE-3, R-FAIL-4 -->

## Shared files touched, and why

<!-- Files under "shared" in specs/lanes.json. Each should carry only the lines that register this work.
     A change to a shared contract goes in its own small pull request first. Say "none" if none.
     Another lane's file needs that lane's yes and [cross-lane] in the title. -->

## Eval scorecard delta

<!-- Paste the before/after rows from evals/scorecard.md, or say "no change". -->

## Hand-off

<!-- What is left, and what the next person or agent must know to pick this up cold. -->

## Checklist

- [ ] New behaviour has an eval case or test citing a requirement ID
- [ ] `npm run check` passes (lint, typecheck, tests, evals), run after the last rebase on `main`
- [ ] `npm run lane` shows no other lane's files, or the title carries `[cross-lane]` and says who agreed
- [ ] `specs/tasks.md` is ticked for what this finishes
- [ ] No keys, tokens, phone numbers or real borrower data in the diff
