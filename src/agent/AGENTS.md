# src/agent

The browser side of the voice conversation: the realtime call, clipping her answer from the microphone, interruption, and the recorded stories that run with no keys. This is product code. It is not about coding agents.

- Nothing here decides a verdict. The browser sends her audio to `/api/turn` and speaks the lines the server returns (R-GUARD-1).
- No `process.env`, and no value import from `src/providers/`, `src/lib/config.ts` or `src/lib/token.ts`. `boundary.test.ts` enforces this (R-RUN-4).
- The model's speech is checked against the turn's lines in `speech-watch.ts`. Keep that check in step with the server's copy in `src/core/call-watch.ts`.
- Behaviour on a real call (interruption, echo, reconnect) cannot be tested here. If you change it, say so, and list it under "Checked by hand" in `specs/requirements.md` if it is new.
