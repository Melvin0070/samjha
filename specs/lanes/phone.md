# Lane: Phone

> **Status on 13 December 2026. Held by Melvin. The order of work is in [split.md](../split.md); this brief holds the detail and the traps.** Pieces 1, 2, 3 and 5 are built. Three real calls out to the test phone were made, and the third passed all six terms. A production stage rehearsal then received a real inbound call and reattached after a deliberate stream cut. On the app-initiated signing call the tester heard the insurance question. The recorded choice stayed pending, so the revised callback still needs live verification.

By the end of 13 December 2026, while the stage laptop is up, anyone can ring Samjha's Indian number, or ask the app to ring their phone, and say the six terms back by voice alone, graded by the same judge as the app. The call can be interrupted, survives a dropped stream, and falls back in named steps. This lane serves "in app and in call both": build depth (turn-taking, fallbacks and a simulated call built beyond the carrier's API), live reliability (a mentor dials it), and voice-first flow (the only Samjha flow with no screen).

The person in this lane holds the Plivo and Vercel accounts. Real calls and hosted settings are theirs to approve.

## Start here

1. `docs/adr/0011-the-phone-channel-on-plivo-with-our-own-orchestrator.md`: what was decided, what was closed off, and what has not yet been tried on a real call.
2. `src/telephony/AGENTS.md`: the folder's rules and Plivo's wire format, with what is not confirmed.
3. `specs/design.md`, "Phone channel": the routes, the call flow, re-attach.
4. `specs/requirements.md`: R-TEL-1 to R-TEL-23 are built; P-TEL-14 is planned for after the finale.
5. `src/app/api/_lib/turn-engine.ts`: `gradeTurn(state, answer)`, the one judge. Pass `{ kind: "audio", audio, channel: "phone" }`.
6. `src/core/session.ts`: `createSession` and `step`, and what a `StepResult` asks to be said.
7. `src/telephony/audio.ts` and `src/telephony/vad.ts`: conversion and the speech detector, with tests beside them.
8. `src/app/api/_lib/store.ts`: where a call's state is kept, under the `call:` prefix.

See the state: `npm run tel:sim -- hi hard`, `npx vitest run src/telephony`, then `npm run check`.

## Order of work

Built and tested with no keys: the call flow, the call, the carrier's signature, ticket and wire format, the media worker, the simulated call, picking a call up on a new stream, and the request that rings a phone. `npm run tel:sim -- hi hard` shows a whole call. What real calls have shown is in `src/telephony/AGENTS.md`, "Seen on real calls".

1. **`phone/real-call`: a real call, heard by a person.** Done for calls out; calls in are still to do. Must be done for the finale to show a call live; until then the phone is shown as the simulated call and said to be simulated.
   - Run `npm run tel:worker` where Plivo can reach it: a tunnel from the stage laptop, or a small always-on host in India (ADR 0013). Set `TEL_PUBLIC_URL` to that address and `PLIVO_AUTH_TOKEN`.
   - Point the number's Plivo application at `{TEL_PUBLIC_URL}/tel/answer/hi` and `{TEL_PUBLIC_URL}/tel/hangup`. This changes what the number does for everyone; the account's owner has agreed to it.
   - Ring the number. Then write down, in ADR 0011 under "Not yet tried" and in `src/telephony/AGENTS.md`: whether the Redirect after the Stream runs, whether the stream's upgrade signature verifies behind the tunnel (the worker logs `signed`), whether `start.callId` is the webhook's `CallUUID`, what `stop` looks like, and whether the phone's own echo trips the interruption. Record only event types, timings and verdicts.
   - Needs keys for the recognisers: with none, the judge cannot hear and the call says a person will come (R-TEL-18).
   - Evidence: a line under "Checked by hand" in `specs/requirements.md`.
2. **`phone/first-line`: the notice on every call.** Done (R-TEL-16). The text is in `src/telephony/notice.ts`; `npm run tel:notice` renders the three clips with a paid call, so run it only when the text changes and the person agrees.
3. **`phone/from-the-app`: calls from the app.** Done (R-TEL-15, R-TEL-19): `src/telephony/place.ts`, the worker's `/tel/call` routes, `src/app/api/tel/call/route.ts` and `src/components/call/CallPanel.tsx`. It rings only the demonstration phone. The hosted app has no worker address yet, so the panel shows only where `TEL_WORKER_URL` and `TEL_WORKER_KEY` are set.
4. **`phone/fallback`: the play-and-record rung.** The callback rung is built (R-TEL-21, `src/telephony/reattach.ts`). Still to do: between the two failed streams and the callback, `answer` returns XML that plays each line and records each answer, graded by the same engine (P-TEL-14). Leave carrier recording off until the recording address is private.
5. **`phone/signing`: the signing check on a call.** Done (R-TEL-22, R-TEL-23). A call asked for with `flow: "signing"` asks the insurance question after the six terms. After a refusal the branch presses "Remove the insurance and ring again" in the call panel, and a second call opens on the revised amount (`reviseAndRing` in `src/telephony/place.ts`). The lines are phone clips under `public/audio-tel/signing/`, named by the hash of their words and made by `node scripts/telephony-audio.mjs`. The three closing lines the offline render never reaches ("chosen", "declined", "review") are recorded by `npm run tel:closings`, a paid call to OpenAI in the voice the worker speaks live; run it again when the Check lane rewords one. Still to do: hear it on a real call.
6. **`phone/private-check`: item 7's questions.** Needs item 2's questions from the Check lane and cases from the Record lane.
7. **`phone/reach`: item 9.** She calls and hears her loan.

When a piece is built, rename its `P-TEL-` rows to `R-TEL-` and tick the task under "Phase T" in `specs/tasks.md`, as `.claude/skills/spec-change/SKILL.md` says.

## You own

`src/telephony/` (the media worker included), `src/components/call/`, `public/audio-tel/`, `evals/fixtures/tel/`, a phone eval dataset if you add one, and `scripts/telephony-audio.mjs`. The full list is in `specs/lanes.json`.

## Shared files you will touch

- `src/lib/config.ts`: the Plivo settings and nothing else.
- `src/components/SamjhaApp.tsx`: one line that mounts the call panel.
- `specs/requirements.md`, `specs/tasks.md`, `specs/design.md`: the TEL and CALL rows and the "Phone channel" section only.
- `package.json`: one dependency. `evals/run.ts`: one line if you add a dataset.

## Seams with the other lanes

- You use `gradeTurn`, `createSession` and `step`, and change none of them. If the engine needs something, send a small contract pull request and tell the Check lane.
- The Check lane's grader fixes for off-script answers reach calls for free, through the engine. Echo is yours: speech that overlaps Samjha's own line must not reach the grader, because a fragment of Samjha's explanation can pass as an answer.
- You use the `Store` interface under the `call:` prefix. The Record lane writes the Redis adapter; you need it merged for piece 4 to hold across instances.
- Piece 6 waits on item 2 (Check) and item 4 (Record).

## Traps

- The worker is not the hosted app. It is a separate Node process (ADR 0013) and nothing deploys it yet. The hosted app on Vercel cannot hold a call past 300 seconds.
- Real calls reach the worker through a tunnel to the stage laptop, not through Vercel. The steps are in `docs/local-deploy.md`.
- The number is linked to a Plivo application whose answer address is an old visual flow. Linking it to Samjha changes what the number does for everyone; the account's owner has agreed to it.
- Signatures are checked against `TEL_PUBLIC_URL`, not the address the worker listens on. A wrong or trailing-slash value refuses every webhook with 403.
- On a phone held to the ear the carrier may send Samjha's own voice back as hers. The stream asks for her side only, and speech over a line is marked for the judge, but only a real call shows whether an echo stops the line.
- With no keys, `gradeTurn` refuses audio. A phone test that needs real recognisers is a paid run.
- `src/app/api/_lib/prompts.ts` attaches recorded audio only for the seed loan. Another loan's lines must be synthesised and guarded.
- Sarvam credit is short. Lean on recorded clips and on OpenAI.
- Never put a phone number in a test, a fixture, a log or a commit. The test phone lives only in `CALL_TEST_TO`.

## Not yours

The grader, the number parser and the script (Check). The Redis adapter, cases and the compliance view (Record). The lender's 1600-series number, WhatsApp, and any call about repayment are out of the finale.
