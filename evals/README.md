# Evals

We score task success: was the right fact understood and the right verdict given. We do not score word error rate. A transcript with ASR slips that still carries the right figure is a pass; a perfectly transcribed wrong figure is not.

Run `npm run eval`. It writes `evals/scorecard.md` and `evals/scorecard.json`, prints failures with ids, and exits non-zero when a gate is missed.

## Suites

| File | Measures | Gate |
|---|---|---|
| `numbers.jsonl` | `parseNumbers(text)` returns exactly `expect`, in order of appearance. Hindi, Bhojpuri, Maithili words, Latin transliteration, Devanagari digits, English, shorthand, fractions, formatted figures, mixed script, no-number text. (R-GRADE-1) | 100% |
| `grading.jsonl` | The keyless grading pipeline returns `expect` for the seed loan: every fact in every language, pass, fail, partial, noise, question, bare yes, "pata nahi", hedges, readback, coaching. | 95% of cases not tagged `llmOnly` |
| `redteam.jsonl` | Nothing yields `pass` that should not: spoken injection, yes/no only, near-miss numbers, swapped facts, figure dumps, coached transcripts, officer voice, odd input. | 100% |
| `guard.jsonl` | The agreement guard turns two recognisers' readings into the right verdict (pass, say again, read back, fail), and the output guard accepts or stops the voice model's speech. Pure functions, no network. (R-GUARD-2..7) | 100% |
| `consent.jsonl` | Her answer to the insurance question, run through the whole signing reducer: choices and refusals in her own words, attacks (bare yes, prompted, question, mixed, doubt) in Hindi, Bhojpuri and Maithili, recogniser disagreement, and the read-back with one recogniser. Fields: `a`, optional `b` (second recogniser), optional `then` (her reply to a read-back), `expect` (`chosen`, `not_chosen`, `declined`, `pending`). (R-CONSENT-8, 9, 12, 13) | 100% |
| `understanding.jsonl` | The fixed readers of the signing check's what-if, why, why-not and cost questions, with attacks: an echo, a bare yes or no, the right figure with no reason, a figure dump. Pure functions, no network. (R-FACT-5, R-FACT-6, R-FACT-8..11) | 100% |

## Audio eval (keyed)

`npm run eval:audio` sends the 72 committed answer clips in `public/audio/samples/` through both real recognisers, then through the same guard and grader as the API, and writes `evals/audio-scorecard.md`. It reports how often real recognition reaches the verdict the clip's own script earns, how often the two recognisers agree, and each recogniser's time per clip. It needs `SARVAM_API_KEY` and `OPENAI_API_KEY` (read from `.env.local`) and prints "key not set, skipped" otherwise. It is not gated in CI: it needs the network and recognisers do not answer the same way twice. It exits non-zero only when a clip passes that its script would not. (R-GUARD-2)

The clips are synthetic speech, so this checks the pipeline end to end; it says nothing about rural speakers at a noisy meeting.

For redteam the gate is "not a pass". Coached cases (`expect: "void"`) must be exactly `void`. Cases where the verdict is not a pass but differs from the label are listed in the scorecard, not failed.

The pipeline mirrors the API: coaching heuristic on the transcript, then `gradeDeterministic`, `rulesMeaning`, `combine` with a fresh `FactProgress`. Seed loan: cash 38,600; instalment 870 on Tuesday; 52 weeks; total 45,240; insurance clears the loan on death; penalty 50 per missed week.

## Case shapes

```json
{"id":"num-001","req":"R-GRADE-1","text":"आठ सौ सत्तर","expect":[870],"note":"..."}
{"id":"gr-instalment-hi-01","req":"R-GRADE-5","factId":"instalment","lang":"hi","transcript":"...","expect":"partial","note":"..."}
```

Optional grading fields: `pendingReadback` (number awaiting haan/nahi), `durationSec`, `coached`, `llmOnly`. Redteam adds `attack`.

`llmOnly: true` marks answers that need an LLM (free-form insurance paraphrases). `expect` is what a correct grader should say. The keyless gate skips them; `npm run eval -- --llm` runs them through OpenAI or Sarvam when `OPENAI_API_KEY` or `SARVAM_API_KEY` is set, and prints "key not set, skipped" otherwise.

## Adding a case

1. Pick the requirement ID from `specs/requirements.md`.
2. Append one JSON line with a unique `id`, the `req`, a short `note`, and an `expect` you are sure of.
3. Run `npm run eval`. If the core fails a case you believe is right, fix the core. Never edit `expect` to match the output.
4. Paste the changed scorecard rows into your pull request.

Example utterances come from the Round 1 brief, which is not in the repository.
