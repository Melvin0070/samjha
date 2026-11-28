# 0003. Deterministic parser plus LLM meaning check

## Context

Numeric facts must be graded exactly, and an LLM alone can be talked into passing (R-GRADE-8) or can hallucinate a number. Insurance and the weekday cannot be reduced to numbers. Because Bhojpuri arrives as Hindi codemix text, the grader sees Hindi spellings of Bhojpuri and Maithili numerals.

## Decision

A pure-TypeScript parser (`parseNumbers`) extracts numbers from Devanagari and Latin script, words and digits, and the deterministic grader compares them with the loan record (exact, or ±1% when she hedges). A meaning check, an LLM at temperature 0 or the rule-based fallback, must also agree with at least 0.7 confidence before a numeric fact passes (R-GRADE-2). The LLM never sees the verdict it is meant to give and its output cannot override a failed numeric check.

## Consequences

- Numeric grading is reproducible and covered by `evals/numbers.jsonl`.
- Prompt injection in the transcript cannot change a number.
- Insurance and weekday rely on the meaning check, so paraphrases beyond keyword reach are tagged `llmOnly` in the evals.
- The parser needs ongoing lexicon work for dialect spellings.
