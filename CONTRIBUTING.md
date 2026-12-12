# Contributing

People and coding agents follow the same rules. Agents start at `AGENTS.md`; each folder may add its own. `docs/README.md` says which doc holds what.

Work goes in this order: spec, eval case, code, scorecard.

1. **Spec.** Behaviour is defined by an ID in `specs/requirements.md`. Add or change a requirement there first, and in `specs/design.md` if a contract moves.
2. **Eval case.** Add a line to `evals/numbers.jsonl`, `evals/grading.jsonl` or `evals/redteam.jsonl` that cites the requirement ID. See `evals/README.md`. Do not weaken an expectation to make it pass.
3. **Code.** Make the case pass. Core stays pure TypeScript with no network access.
4. **Scorecard.** Run `npm run eval` and paste the changed rows from `evals/scorecard.md` into the pull request.

Before pushing: `npm run lint && npm run typecheck && npm test && npm run eval`.

Commits use Conventional Commits: `type(scope): imperative subject`, with types feat, fix, chore, refactor, docs, test or perf, for example `fix(grader): reject two candidate amounts`.

Never commit keys, `.env` files or real borrower data. The seed borrower is illustrative.
