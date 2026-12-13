# 0011. The phone channel: Plivo, a live audio stream, and our own orchestrator

Applies to the finale build. It replaces the phone line decided in `specs/finale.md` on 7 December 2026 (Twilio, record and play). It amends ADR 0001, ADR 0006 and ADR 0009 for calls only.

## Context

- The finale plan placed the private call through Twilio, played recorded lines and recorded each answer. Twilio can call India only from a number outside India, so Samjha's number would have been foreign, and a judge could not simply dial it.
- The team holds a Plivo account in Plivo's India region, with a Bengaluru landline number that takes and places calls.
- Record and play cannot be interrupted and cannot tell when she has finished speaking. The app does both (R-VOICE-7, R-VOICE-8). A call that is worse than the app is not the same check.
- Connecting the call to a realtime model was measured in ADR 0005. On phone-grade Hindi a realtime model alone got 32 to 39% of spoken values wrong, against 3 to 8% for transcribe-then-parse. On a call there is no browser to cut her answer clip, so the server sits in the audio path whatever is chosen.
- A call has no browser to carry the signed token (ADR 0001), and a carrier webhook may land on another instance.
- The hosted app runs on Vercel's Hobby plan. A function, and so a WebSocket it holds, ends after 300 seconds. A check with re-explanations can run longer than that.

## Decision

1. **Carrier.** Plivo. Calls arrive on and leave from the team's Indian number. The carrier is reached through one adapter, so no other code names a vendor.
2. **Transport.** Plivo's two-way audio stream: 8 kHz μ-law frames over a WebSocket to our server, and audio back the same way. The same Next.js app serves the WebSocket, through `upgradeWebSocket` from `@vercel/functions` on a route. The hosted functions run in the Mumbai region.
3. **No model on the line.** The call is run by our own orchestrator, a state machine with no language model in its loop. It sends only audio the server issued: the recorded clip of a script line, or speech made from text the server composed, which passes the output guard first. For a loan whose lines are all recorded, nothing is synthesised during the call.
4. **One judge.** Her answer is cut from the line audio by our own speech detector, converted, and handed to `gradeTurn` in `src/app/api/_lib/turn-engine.ts`, the engine the app uses: two recognisers, the agreement guard, the grader and the reducer. A call adds no second grading path (R-TEL-1).
5. **Turn-taking is pure.** The call flow is a reducer over events (stream opened, speech started, speech ended, clip played, key pressed, timer fired, answer graded) that returns effects (play, stop playing, grade, save, hang up). It reads no clock and no network. A whole call is therefore simulated in tests from committed clips.
6. **State.** The session state of a call lives in the store, keyed by the carrier's call id, with a time to live, for the life of the call. It is saved after every turn. This is the one place a running check is held on the server.
7. **Surviving the time limit and a dropped stream.** Before the platform's limit, at a turn boundary, the orchestrator closes the stream itself. The carrier then runs the next instruction in the call's XML, which sends it back to our answer route. That route reads the saved state and opens a fresh stream at the same question. A stream that drops for any other reason takes the same path.
8. **Fallbacks, in order.** The live stream. A fresh stream. Plain carrier XML that plays each line and records each answer, graded by the same engine. A spoken promise that a person will call back, recorded as a request. Keys on the keypad repeat a line or ask for a person. They never answer a question, because a key press is not her own words (R-VOICE-1).
9. **Trust.** A webhook is accepted only when Plivo's V3 signature on it verifies. A stream is accepted only with a short-lived ticket that our answer route signed for that call id, carried in the stream's path. A call is placed only when a person asks for it in the app, only to an Indian number, within a limit per session and per day, and proof of the request is kept. A phone number is masked everywhere except in the request to the carrier.
10. **No keys.** Without carrier keys the phone layer says "key not set", and a simulated call runs the same orchestrator over the committed clips (ADR 0004).

## Alternatives closed

- **Twilio.** A foreign number, and no Indian number to be had in a week.
- **SIP into the realtime model.** ADR 0005's error rate on phone audio, and the guard would have to be rebuilt around a model that hears the line itself. Worth another look when a realtime model passes the audio eval at 8 kHz.
- **A hosted voice-agent platform, or an agent framework run as a service beside the app.** These own the turn-taking and put a language model in the loop. Our judge would become a tool the model may or may not call, which is what ADR 0005 rules out, and a second deployable breaks the one app of ADR 0008. We take their patterns (speech detection, interruption, playback checkpoints) and not their runtime.
- **Record and play only.** Kept as the third rung, not the main path.
- **A separate always-on server for the stream.** It avoids the 300-second limit. It costs a second deployable and a second home for keys the night before the finale, and the re-attach in point 7 is needed anyway for dropped streams.

## Not yet tried

These are written down so that nobody takes them as known. Each is tried on the first real calls, and this list is corrected then.

- That Plivo runs a redirect placed after the stream when our server closes the socket. Its documentation says later XML runs once the stream disconnects, and its examples put other instructions there.
- The exact string Plivo signs on the WebSocket upgrade. Until that is confirmed the ticket is the stream's protection, and the signature is recorded, not enforced.
- Whether Plivo's rule that both legs of an Indian call stay in India says anything about where the stream's server runs.
- Whether a query string on the stream's address survives. The ticket is in the path for that reason.
- Audio quality and recogniser error on real phone audio. The ten test calls of item 7 measure it.

## Patterns taken from sktm-voice-agent

Taken as patterns, not code or runtime, from an earlier Plivo voice agent of the team's:

- Outgoing audio is padded to whole 20 ms frames of μ-law silence and sent in messages well under the size limit (`src/telephony/frames.ts`).
- A checkpoint follows each line, so playback is known to have finished rather than guessed from a timer.
- Leading silence in each line clip is cut to 30 ms before the first sample louder than 200, so a line starts as soon as it is sent (`src/telephony/trim.ts`, `node scripts/telephony-audio.mjs --trim`).

## First build notes

- The disclosure (R-TEL-16) is spoken by the carrier's `Speak` from fixed text in `src/telephony/xml.ts`, before the stream opens. It is text the server composed, not a model, so it fits point 3; it moves to a recorded clip at the next paid audio run.
- The ticket is signed with `SESSION_SECRET`. Without it the secret is per process, so a stream landing on another instance is refused. Set it wherever calls run.
- The V3 signature check reproduces the string that Plivo's Node SDK builds, and its tests use vectors that SDK accepted. A webhook address with a query string is refused, since ours have none.

## Consequences

- A call is the first Samjha flow with no screen at all.
- A running check is now held on the server, for calls only. The app's token rule is unchanged.
- Until the Redis store is added to the hosted project, call state is seen by one instance only. A stream that reconnects on another instance starts the check again. `specs/finale.md` lists the store under what is needed from the team.
- The number is a landline-series number. Under the telecom rules as Plivo states them, a lender's calls about a loan belong on a 1600-series number that the lender registers, and cold calls are not allowed. Samjha's calls are demonstrations to phones whose owners asked for them. P-CALL-2 keeps the lender's number as the product rule.
- Speech on a call is processed where the recognisers run, outside India for one of them. Calls stay marked as demonstrations (R-REL-4).
- One more service can fail on stage. Gate G11 in `specs/finale.md` tries the story with it switched off.
