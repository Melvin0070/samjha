# src/providers

Adapters to outside services: speech recognition, speech output, the meaning check, coaching detection.

- Server only. `src/agent/boundary.test.ts` fails when browser code imports an adapter, the config or the token signer.
- Every adapter has a keyless path. `registry.ts` picks by which keys are set, and a missing key never throws at startup.
- A new adapter implements an interface in `types.ts`. Changing that file is a contract change: update `specs/design.md`, including its provider table.
- A recogniser is never given a hint of the expected answer (R-GUARD-2).
- Model names live in `src/lib/config.ts`. Do not write one inline.
