# 0004. Keyless mode is first class

## Context

The submission is checked by an automated evaluator that runs `docker compose up` on an unknown machine with no `.env` and no API keys (R-RUN-1). The full flow must still work (R-RUN-2).

## Decision

Every provider layer has a keyless fallback and never throws at startup: browser speech recognition and bundled sample answers for ASR, pre-rendered audio then browser speech for TTS, `rulesMeaning` and canned re-explanations for meaning, and a transcript heuristic for coaching. `/api/health` and the UI show "key not set" for any layer on its fallback (R-RUN-3). Compose passes keys through with empty defaults and treats `.env` as optional.

## Consequences

- The default demo needs no secrets and CI can run the real container.
- Keyless grading is the CI gate, so rule quality is measured and visible in the scorecard.
- Cases that genuinely need an LLM are tagged `llmOnly` and run only with `npm run eval -- --llm` and a key.
- Two code paths must be kept in step; the shared interfaces in `providers/types.ts` limit drift.
