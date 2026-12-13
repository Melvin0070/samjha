# Lane: Phone

By the end of 13 December 2026 anyone can ring Samjha's Indian number, or ask the app to ring their phone, and say the six terms back by voice alone, graded by the same judge as the app. The call can be interrupted, survives a dropped stream, and falls back in named steps. This lane serves "in app and in call both": build depth (turn-taking, fallbacks and a simulated call built beyond the carrier's API), live reliability (a mentor dials it), and voice-first flow (the only Samjha flow with no screen).

The person in this lane holds the Plivo and Vercel accounts. Real calls and hosted settings are theirs to approve.

## Start here

1. `docs/adr/0011-the-phone-channel-on-plivo-with-our-own-orchestrator.md`: what was decided, what was closed off, and what has not yet been tried on a real call.
2. `src/telephony/AGENTS.md`: the folder's rules and Plivo's wire format, with what is not confirmed.
3. `specs/design.md`, "Phone channel": the routes, the call flow, re-attach.
4. `specs/requirements.md`: R-TEL-1 to R-TEL-14, R-TEL-16 to R-TEL-18 and R-TEL-20 (built); P-TEL-15 and P-TEL-19 (yours to build).
5. `src/app/api/_lib/turn-engine.ts`: `gradeTurn(state, answer)`, the one judge. Pass `{ kind: "audio", audio, channel: "phone" }`.
6. `src/core/session.ts`: `createSession` and `step`, and what a `StepResult` asks to be said.
7. `src/telephony/audio.ts` and `src/telephony/vad.ts`: conversion and the speech detector, with tests beside them.
8. `src/app/api/_lib/store.ts`: where a call's state is kept, under the `call:` prefix.

See the state: `npx vitest run src/telephony src/app/api/_lib/turn-engine.test.ts`, then `npm run check`. There is no call to hear yet.

## Order of work

Pieces 1 to 3 must be merged for the finale. Pieces 4 and 5 are wanted. Pieces 6 and 7 are stretch.

1. **`phone/walking-call`: a real call that speaks.** A call to the number, and a call placed by a script to the test phone, hears Samjha's first line and is hung up cleanly.
   - Requirements: R-TEL-6, R-TEL-16, and the clip half of R-TEL-8.
   - Code: routes under `/api/tel/` (answer, stream, hangup); in `src/telephony/`, a pure V3 signature check, a pure signed ticket (HMAC with the session secret, call id, expiry), and an XML builder; Plivo settings read in `src/lib/config.ts` (shared, a few lines). Add the `@vercel/functions` package for `upgradeWebSocket`; check its dependency tree first.
   - Evidence first: tests for the signature check against the worked example in Plivo's signature page, for a ticket that expires or names another call, and for the XML. Then one real call, noted under "Checked by hand".
   - This call also settles the list under "Not yet tried" in the ADR: whether the Redirect after the Stream runs, what the upgrade's signature covers, whether `CallUUID` is the `request_uuid`, and what `stop` looks like. Correct the ADR and the folder's rules with what you saw.
   - Closes: "A call to Samjha's Indian number is answered by Samjha…", "The first line says…", "The server accepts a webhook only when Plivo's signature on it verifies, and a stream only with its own ticket."
   - Size: 2 to 3 hours.
2. **`phone/call-flow`: the pure call flow and a simulated call.** The reducer described in the design, driven in tests by the committed clips in `evals/fixtures/tel/` and `public/audio-tel/`.
   - Requirements: R-TEL-7, R-TEL-9, R-TEL-10, R-TEL-11, R-TEL-12, R-TEL-18.
   - Code: all in `src/telephony/`, pure. The simulator feeds a clip's frames through the speech detector, turns them into events, and applies the effects to a fake line.
   - Evidence first: one test per case. A pass (her clip after the question, the next line plays). A second explanation after a wrong answer. Silence asked again and not counted, three times, then the polite end. An interruption while a line plays clears the line. A cough shorter than the minimum does not. Speech that ends before Samjha's line ends is not graded. A key repeats the question and passes nothing. A hang-up leaves nothing passed.
   - With no keys `gradeTurn` refuses audio (503, layer `asr`), so the simulator hands it the sample's id, `{ kind: "sample", id }`, for the clip it just played. The flow and the engine are still the real ones.
   - Closes: "A simulated call runs in the checks with no keys…", "She can interrupt Samjha…".
   - Size: 3 to 4 hours.
3. **`phone/check-on-call`: the six terms on a real call.** The socket handler turns frames into events and effects into messages; the flow from piece 2 runs the check.
   - Requirements: the rest of R-TEL-7 and R-TEL-8, by hand on a real call.
   - A `StepResult` says what to speak as `SayItem`s. A fixed line is its clip. A read-back and a second explanation have no clip today: render them for the seed loan (a paid run, small; ask first), or speak them through the existing speech provider and convert with `toLine`.
   - Closes: "She says the six terms back on the call with no screen and no key press…".
   - Size: 3 hours, plus calls.
4. **`phone/survive`: a call that survives.** State saved after every turn, re-attach at a turn boundary after 240 seconds and after a drop, the play-and-record rung, the promise of a call back, and a sealed record on hang-up.
   - Requirements: R-TEL-13, R-TEL-14, R-TEL-17, R-TEL-20. Needs the Record lane's Redis adapter to hold across instances; with memory it holds on one instance.
   - Closes: "A call longer than five minutes carries on…", "With the stream switched off the call still runs…".
5. **`phone/from-the-app`: calls from the app.** The `call` route with its limits and proof of the request, the `state` route, and a call panel mounted by one line in `src/components/SamjhaApp.tsx`.
   - Requirements: P-TEL-15, P-TEL-19.
   - Closes: "…a call asked for in the app reaches the named test phone", "The officer's screen shows the call's turns…".
6. **`phone/private-check`: item 7's questions.** Needs item 2's questions from the Check lane and cases from the Record lane.
7. **`phone/reach`: item 9.** She calls and hears her loan.

When a piece is built, rename its `P-TEL-` rows to `R-TEL-` and tick the task under "Phase T" in `specs/tasks.md`, as `.claude/skills/spec-change/SKILL.md` says.

## You own

`src/telephony/`, the routes under `src/app/api/tel/`, `src/components/call/`, `public/audio-tel/`, `evals/fixtures/tel/`, a phone eval dataset if you add one, and `scripts/telephony-audio.mjs`. The full list is in `specs/lanes.json`.

## Shared files you will touch

- `src/lib/config.ts`: the Plivo settings and nothing else.
- `src/components/SamjhaApp.tsx`: one line that mounts the call panel.
- `specs/requirements.md`, `specs/tasks.md`, `specs/design.md`: the TEL and CALL rows and the "Phone channel" section only.
- `package.json`: one dependency. `evals/run.ts`: one line if you add a dataset.
- A file named `vercel.json` at the root to put the functions in Mumbai. Measure a turn in the app before and after on a preview.

## Seams with the other lanes

- You use `gradeTurn`, `createSession` and `step`, and change none of them. If the engine needs something, send a small contract pull request and tell the Check lane.
- The Check lane's grader fixes for off-script answers reach calls for free, through the engine. Echo is yours: speech that overlaps Samjha's own line must not reach the grader, because a fragment of Samjha's explanation can pass as an answer.
- You use the `Store` interface under the `call:` prefix. The Record lane writes the Redis adapter; you need it merged for piece 4 to hold across instances.
- Piece 6 waits on item 2 (Check) and item 4 (Record).

## Traps

- The hosted plan ends a function, and its WebSocket, at 300 seconds. Design for the re-attach from the start; do not find it at minute five of a demo.
- Preview deployments are behind Vercel's sign-in, so Plivo cannot reach them. Until the team decides otherwise (`specs/finale.md`, "Needed from the team"), real calls run against the production address.
- The hosted functions run in the United States today. Calls want Mumbai.
- The number is linked to a Plivo application whose answer address is an old visual flow. Linking it to Samjha changes what the number does for everyone; the account's owner has agreed to it.
- Whether the local dev server can upgrade a WebSocket has not been tried. Keep the socket handler thin and test the flow through the simulator.
- With no keys, `gradeTurn` refuses audio. A phone test that needs real recognisers is a paid run.
- `src/app/api/_lib/prompts.ts` attaches recorded audio only for the seed loan. Another loan's lines must be synthesised and guarded.
- Sarvam credit is short. Lean on recorded clips and on OpenAI.
- Never put a phone number in a test, a fixture, a log or a commit. The test phone lives only in `CALL_TEST_TO`.

## Not yours

The grader, the number parser and the script (Check). The Redis adapter, cases and the compliance view (Record). The lender's 1600-series number, WhatsApp, and any call about repayment are out of the finale.
