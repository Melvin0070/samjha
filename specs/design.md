# Samjha design (v2, guarded realtime)

The implemented v2 design is described below. For new work, [ADR 0013](../docs/adr/0013-production-voice-and-trust-boundaries.md) and the [production workflow](production-workflow.md) supersede the older proposals here where they disagree. Keep new route and type contracts in this file as they land.

## Signing contract (ADR 0013)

`SessionState` and its read-only `SessionView` may carry `signing` with a phase (`terms`, `consent`, `recheck`), a typed insurance decision, the quoted premium, attempt count and terms revision. The original six-term recording path is unchanged when `signing` is absent. `POST /api/session` accepts optional `flow: "signing"` and, with it, optional `need` (a `StatedNeed`: her four answers before sanction). `SessionState` then carries `need` (`NeedProgress`): her words, tags for the record, and the amount question's state; a lower amount ends the check `changed`. `changed`, `declined` and `not_finished` do not allow release. `POST /api/session/revise` accepts the latest signed token for a changed loan; only a server-approved removal can resume it and revise its terms. A `Prompt` may carry an expiring `audioTicket` for checked playback; it does not grant access to grading or release. Audio answers to the shared judge and `/api/turn` can carry a playback overlap hint (`overSamjha: true` in the engine; `overSamjha=1` in multipart). It can turn a bare acknowledgement into a repeat request and never earns a pass. The deterministic `Intent` adds `repeat`; wire verdict remains `question`.

## Principle

The realtime model is the voice. The server is the judge. The model holds the conversation and handles interruptions; it has no tool that passes a fact and its transcript of her speech is never used for grading. Her answer audio is captured in the browser, sent to our server, and graded there by two recognisers and a deterministic parser. The server then tells the model what to say next.

## Shape

One Next.js app, one container, port 3000, and a separate worker process for phone calls ("Phone channel" below). In the app, session state travels as an HMAC-signed token, and audio between the browser and the model goes over WebRTC directly. The server does hold its own watch connection to a live voice call (R-GUARD-8), and a phone call's state is in the store.

```
            ┌──────────── WebRTC audio + events ────────────┐
 browser ───┤                                               ├─── gpt-realtime-2.1
   │        └───────────────────────────────────────────────┘
   │ 1. POST /api/session        → signed token, first lines
   │    POST /api/realtime {token, sdp} → SDP answer and the token re-issued with the call id
   │                               (the server calls /v1/realtime/calls; no credential reaches the browser)
   │ 2. speech_stopped event     → browser cuts her answer clip from its own mic buffer
   │ 3. POST /api/turn {token, clip}
   │        verify token
   │        Sarvam ASR  ║  OpenAI ASR        (parallel, different vendors)
   │        parse figures from each           (core/numbers)
   │        agreement gate                    (core/guard)
   │        grade + meaning check             (core/grader)
   │        step(state, event)                (core/session)
   │    ◀── new token, verdict, directive
   │ 4. browser sends the directive to the model and asks it to respond
   │ 5. model's output transcript, as it is written → figures checked against the turn's lines (core/guard)
   │        mismatch → cancel response, play pre-rendered line
   │    The same check runs on the server, on its own connection to the call (core/call-watch),
   │    so it holds whoever asked the model to speak.
```

Realtime session settings: `turn_detection: semantic_vad` with `create_response: false` and interruption on, so the model never answers her on its own; a response is created only after the server's lines arrive. The server forwards the browser's SDP offer to `/v1/realtime/calls` with its own key.

## Ask Samjha

`POST /api/ask` takes the signed session token and her question, spoken or typed. A spoken question goes through both recognisers; if they hear different amounts she is asked to say it again, the same rule as the check itself. `askRecord` in `src/core/script.ts` then answers from the loan in the token: an amount that is not one of her loan's figures, or words like "extra", gets the refusal with her instalment and penalty; one of her own figures or a topic word gets that term's line; anything else gets "ask the branch". It is deterministic and read-only: no model, no ledger entry, no new token (R-ASK-1..4). A question about her own death is answered from the insurance term; a question about anyone else's gets a line saying the insurance covers her life and to ask the branch. The browser converts her recorded question to 16 kHz WAV before sending it, because one of the two recognisers does not accept the browser's own recording format.

## Try to break it

`GET /api/need?lang&loan` returns `{questions: [{question, prompt, textEn}], amountAgain}`, the four open questions as signed prompts. `POST /api/need` (multipart: `lang`, `question`, and `text` or `audio`) returns `{heard, amount, again}`. It holds no state: the browser keeps her answers and sends them once as `need` with `/api/session` (R-NEED-8). The browser asks them one after another with `src/components/flow/need-run.ts`, which cuts each answer with `MicTurns` and a longer closing pause than the signing check, because these answers are sentences (R-NEED-10).

`POST /api/break` (multipart: `fact`, `lang`, and `text` or `audio`) builds a throwaway seed-loan session at that term and hands the answer to `gradeTurn`, the same judge as `/api/turn`. It returns each step (readings with their numbers, numbers found, agreement, reason, verdict, whether the term would be done) and no token: nothing is signed, stored or released (R-GUARD-11). Typed answers have one reading, so the agreement step shows as not checked. Spoken answers with no recogniser key are refused with `key not set` and the page says the step was not checked. `/break` offers one-tap attacks read from `evals/redteam.jsonl`.

## More than one loan

`LOANS` in `src/core/loan.ts` holds two illustrative loans. The lines, grader, guard, speech check and Ask Samjha take the loan from the session. Recordings and sample answers exist for the first loan only, so for any other loan no recording is ever attached to a line and the sample tray is empty.

## Robustness

Found by an independent review and fixed; each has a test.

- The token rides in request bodies, never in a header: it grows with the record and passes Node's 16 KB header limit within one check.
- A check stops at 100 turns in the record (R-FAIL-11). Silence, questions and "say it again" are not counted as failures, so nothing else bounded it.
- The last turn's response is kept per session. The same token sent again gets that response rather than "stale", so a reply lost on a bad network does not strand the check (R-FAIL-9). It replays what was already committed and changes nothing.
- The turn is committed only after its lines exist, and request bodies are size-capped while being read, not from `Content-Length` alone.
- Signed lines are bound to the session id, and the call starts with signed instructions, because the browser's own `session.update` on connect echoes the session's instructions to the watch.
- A kept half (R-GRADE-5) is taken back by a later different figure only when it is said as an amount: `DeterministicGrade.amountFigures` leaves out figures followed by a unit of weeks or time, so "बावन हफ्ते" beside the day does not retract the instalment but "52 रुपये" does.
- A voice connection that only stutters is given four seconds before it is treated as lost; a reconnect that fails keeps the check where it was.
- An answer is posted 600 ms after `speech_stopped`. If she starts again inside that window, the turn detector had split one answer ("अड़तीस हज़ार … छह सौ"), so the same answer continues from its first start and is graded once.
- The microphone runs at the device's own rate (Firefox refuses a 16 kHz context on a 48 kHz mic); the answer clip is resampled to 16 kHz WAV in the browser.
- The session store keeps each session's call id and latest signed lines, so a turn that commits while a reconnect is creating a call still hands its lines to the new call's watch. A retry of a turn still in flight waits for that turn's reply instead of getting "stale".
- A model-written re-explanation is spoken only if its figures are the loan's own (or the canned re-explanations' sums and splits) and it names no other weekday; otherwise the canned one is said.

## Turn latency

Nothing that decides waits on anything that does not:

- The meaning check is skipped when its most favourable answer could not change the verdict (a wrong figure, "I don't know", silence, a question).
- When a fail is already certain, its re-explanation is written while the answer is still being checked.
- The English gloss is for the record. Her reply waits at most 1.5 s for it; a late gloss is left empty.
- The gloss and the re-explanation run at a lower reasoning effort than the grade, which keeps the model's default.
- A slow provider does not stall the turn (R-FAIL-10). The meaning check gets 4 s and the re-explanation 3.5 s; after that the rule-based check or the canned re-explanation stands in. The rules pass nothing the deterministic check did not find, so a pass they give is safe; a fail they give in place of a late check is asked again rather than counted.

## Directive

What `/api/turn` returns for the voice to say: `prompts` (each line with `freedom: "verbatim" | "rephrase"`) and `mode` (`"open"` or `"hold"`). Fixed lines, read-backs and the say-again line are verbatim; only re-explanations may be rephrased. The model is told nothing about the loan beyond these lines, and its standing rules (`src/core/voice-rules.ts`) are repeated with every turn because per-response instructions replace the session's.

A tampered browser cannot pass a fact: state moves only in `/api/turn`, under a signed token (R-GUARD-1, R-REL-2). Where the server's watch on the call is running it cannot make the model say anything but the turn's lines either (R-GUARD-8); without the watch, only the browser checks the speech. A sample or typed answer marks the session as a demonstration for good (R-REL-4).

## Guard

- **Input (R-GUARD-2..4).** Each reading is graded deterministically on its own. `agree` compares the outcomes (figure matched, weekday, contradictions), not the wording, so an incidental number is not a disagreement. Two different wrong figures are a disagreement: that is a mishearing, and failing her for it would count the recognisers' error against her. Agree: the primary reading's grade stands. Disagree: neither passes nor fails; she is asked to say it again and no figure is named, so the question cannot leak the answer. One reading only: any figure it would keep is read back first. Recognisers get no key terms, because biasing them toward the expected figure makes them "hear" it.
- **Output (R-GUARD-5, R-GUARD-6).** `speechFault` checks the model's transcript against the turn's lines: no figure it was not given, none dropped, no other weekday, every line marked verbatim present (by its words other than figures), and no speech running far past the length of its lines, rephrased or not. A fault cancels the response and plays the committed recording. A figure or weekday it was not given is caught in the running transcript (`earlySpeechFault`, R-GUARD-7), which runs ahead of the audio, so it is usually cut before she hears it; a figure counts only once a word follows it, since "आठ सौ" may be on its way to "आठ सौ सत्तर". A dropped figure or a strayed line can only be judged when the transcript completes.
- **Server watch (R-GUARD-8).** `/api/realtime` starts a connection to the call that lasts as long as the call; `/api/turn` writes each turn's lines, signed and numbered, into the call's session instructions, and the watch reads them there. `CallWatch` then judges every response's transcript against those lines and cancels what fails, whoever asked for it. Unsigned instructions lock it; older signed lines never replace newer ones. In Docker it lasts the whole call; on serverless hosting it lasts as long as a function may run, and the token records when it ends. See `docs/adr/0006-server-watch-on-the-call.md`.
- **Second voice (R-FAIL-4, R-FAIL-8).** Prompt-word heuristics on either reading (diarization is finale work). A hit voids the attempt and returns `mode: "hold"`; the browser then turns off the model's turn detection and mutes the mic track except while the key is held.

## Layers

| Path | Role | Rules |
|---|---|---|
| `src/core/` | Number parser, guard, grader, session reducer, ledger, script lines, seed loan | Pure TypeScript. No network, no `process.env`, no clock reads in reducers. |
| `src/providers/` | Sarvam ASR, OpenAI ASR, second-voice heuristic, meaning check, Sarvam TTS | One interface each in `providers/types.ts`. Missing key → reported as unavailable, never a throw at startup. |
| `src/app/api/` | `session`, `session/revise`, `realtime`, `turn`, `ask`, `samples`, `break`, `release`, `tts`, `tel/call`, `health` | Thin: verify, call providers, call `step`, sign, respond. |
| `src/agent/` | Browser side: WebRTC connection, mic ring buffer and clip cutting, line relay, output guard, hold-to-talk mode, and the recorded conversations used when no realtime key is set (R-RUN-2); the signing check's own microphone loop with issued audio and no voice model (`useSigningMic.ts`, `mic-turns.ts`, R-VOICE-13) | Client only. Never imports a provider. |
| `src/telephony/` | The phone channel: audio conversion, speech detection, the pure call flow, the media worker | Runs outside Next.js. Uses the same turn engine; adds no second grading path. |
| `src/components/` | Officer setup, conversation screen, result | Borrower screen shows one picture and figure per fact and who is speaking; no text she must read. |
| `evals/` | Golden sets and runner | Each case cites a requirement ID. |

Kept from v1 because it is pure, tested and unaffected by how audio arrives: the number parser and lexicon, grader, ledger, script lines, seed loan, provider adapters and eval cases. New in v2: the guard, the clarifying turn in the session reducer, the realtime route, everything in `src/agent/`, and the conversation screen. The v1 hold-to-talk screen and browser speech recognition are removed.

The release route verifies the signed state and ledger, then requires a passed outcome with the exact ordered facts from `checkFacts(state.loan)` and every fact passed. The latter describes the six floor facts and any required loan clauses, up to ten in all. Duplicate or unrecognized clause IDs refuse release. The route then claims `sess:<id>:released` in the selected store before responding. The same claim covers all requests for that session. An unavailable store, changed terms and a declined loan each receive an explicit refusal (R-REL-2, R-REL-5 and R-REL-6).

For an eligible Sunita signing demonstration, the release route derives the expected app record from the signed state and verifies the stored record's seal. It writes a private reverse lookup from the opaque record ID to the session claim key before attempting the same atomic claim. The winner binds both the record ID and its seal, including for the revised offer. A later server lookup verifies the stored record and requires the exact winning claim. An earlier `1` claim still prevents a second release. A missing or different sealed record may leave the release unassociated. The lookup is internal and requires a separate authorization check wherever it is used (R-REL-7).

## Provider table

| Job | Keyed | Without key |
|---|---|---|
| Conversation | OpenAI `gpt-realtime-2.1` over WebRTC | Recorded conversations |
| Recogniser A | Sarvam `saaras:v4`, verbatim, `hi-IN` (`mai-IN` for Maithili) | Cached output for recorded clips |
| Recogniser B | OpenAI `gpt-transcribe` | Cached output for recorded clips |
| Meaning check | OpenAI JSON-schema output | Rule-based check |
| Second voice | Transcript heuristic | Transcript heuristic |
| Fixed lines | Pre-rendered Sarvam `bulbul` audio, committed | Same files |

No provider supports Bhojpuri natively. Both recognisers transcribe it as Hindi, so the parser accepts Bhojpuri numerals as a Hindi recogniser would spell them. Sarvam runs in verbatim mode, which returns number words and leaves the figures to our parser: its own digit formatting wrote the Maithili "अड़तीस हजार छह सय" as 38006 and "आठ सय सत्तर" as 8:70 (`evals/audio-scorecard.md`). The realtime model is told her dialect and given the fixed lines to speak as written; the output guard catches drift in figures, not in wording.

## Checked and open

Checked against the real model: the WebRTC exchange, `create_response: false` with interruption on, switching turn detection off and on, and verbatim Hindi and Bhojpuri lines with figures.

Still open, and only a phone in a room can settle them:

1. Clip cutting: the clip starts where the microphone's own loudness says she began (`src/agent/onset.ts`, R-VOICE-9), at least 700 ms and at most 1.5 s before `speech_started` arrived, and never before Samjha went quiet. The threshold is set against the room's own noise; how it holds at a real group meeting is unmeasured.
2. Latency: `/api/turn` reports `checkMs` and `timings` (`hearMs`, `gradeMs`, `linesMs`), and the grader's English `reason` for the verdict (R-VOICE-11). Measured with the committed Hindi sample clips against the real services: about 3 s for a pass (recognisers about 1 s, meaning check about 2 s) and about 4 s for a fail, where the re-explanation is the long pole. That is still slow for a conversation; streaming recognition is the next step.
3. Echo: the phone speaker into the open microphone.

If 1 or 3 fails, the fallback is browser-side silence detection for clip boundaries, or the hold-to-talk mode that already exists.

## Phone channel

A call is a second way into the same check. Why it is built this way is in `docs/adr/0011-the-phone-channel-on-plivo-with-our-own-orchestrator.md`. The lane's working brief is `specs/lanes/phone.md`, and the carrier's wire format is in `src/telephony/AGENTS.md`.

Built: the shared judge (`src/app/api/_lib/turn-engine.ts`, R-TEL-1), the `phone` value of `AnswerChannel` in `src/core/types.ts` (R-TEL-5), audio conversion (`src/telephony/audio.ts`, R-TEL-2), the speech detector (`src/telephony/vad.ts`, R-TEL-4), phone-grade clips (R-TEL-3), the call flow (`src/telephony/call-flow.ts`), the call itself (`src/telephony/call.ts`), the carrier's signature, ticket and wire format (`src/telephony/signature.ts`, `src/telephony/ticket.ts`, `src/telephony/plivo.ts`), the media worker (`src/telephony/worker.ts`) and the simulated call (`src/telephony/sim.ts`). Real calls through it are recorded in `src/telephony/AGENTS.md`. Not built: the play-and-record rung (P-TEL-14).

The worker is its own always-on Node process in the same repository, as ADR 0013 decided, so a call is not cut by a hosting time limit. It imports the same engine and store as the app.

```
 caller ── phone network ── Plivo ── POST /tel/answer/{lang} (signed)
                              │         → XML: a Stream to wss://…/tel/stream/{lang}/{ticket}, then a Redirect back to answer
                              │
                              ├── WebSocket: 8 kHz μ-law frames in; playAudio, clearAudio, checkpoint out
                              │      frames → speech detector → call flow → her clip → 8 kHz WAV → gradeTurn → next lines
                              │      lines  → recorded μ-law clips (or guarded speech) → playAudio, then a checkpoint
                              │      the call's state is saved to the store before each line is spoken
                              │
                              └── POST /tel/hangup (signed) → the record is sealed as it stands
 no keys: `npm run tel:sim` runs the same call flow and engine against a pretend line and the committed clips
```

- **Worker routes.** `POST /tel/answer/{lang}` returns the call's XML; it is where a call starts and where it comes back for a new stream. `/tel/stream/{lang}/{ticket}` is the WebSocket. `POST /tel/hangup` is the carrier's hang-up. `GET /healthz` says whether the carrier key is set. A webhook without Plivo's signature gets 403 and no XML (R-TEL-6).
- **Call flow** is a pure reducer in `src/telephony/call-flow.ts`: a state and an event give a new state and a list of effects. Events: lines are ready, a line was played to its mark, her speech started, her speech ended, a tick of the audio clock, a key, the judge could not hear, a hang-up. Effects: play, clear, grade this stretch of audio, say the lines again, say that a person will come, hang up, seal. The turn-taking clock counts audio frames, so a whole call runs in a test. Wall-clock limits separately end calls with stalled audio or grading.
- **When a stream will not open.** Each answer webhook counts a stream offered; the stream's `start` clears the count. At the third answer with none opened the worker returns `<Play>{TEL_PUBLIC_URL}/tel/clip/{lang}/person.wav</Play><Hangup/>`, writes `call:callback:{callId}` and seals the call (R-TEL-21; `src/telephony/reattach.ts`). The clip address serves that one committed line as WAV and nothing else.
- **Calls from the app.** `POST /api/tel/call { token }` checks the session token and asks the worker, `POST {TEL_WORKER_URL}/tel/call { sessionId, lang, ledgerHead }` with `Authorization: Bearer {TEL_WORKER_KEY}`. The worker reserves a slot for the session and UTC day, writes the proof (`call:ask:{ref}`), and rings the demonstration phone with the answer address `/tel/answer/{lang}/{ref}`; it answers `{ ref }`. A known carrier refusal frees the reservations. When the carrier's signed answer webhook arrives on that address the call is tied to the request (`call:ref:{ref}`). `GET /api/tel/call?ref=` relays `GET /tel/call/{ref}`: `{ state, lang, endReason, factIndex, facts, turns: [{ seq, factId, verdict }] }`, with state `ringing`, `no_answer`, `on` or the check's outcome. `GET /api/tel/call` with no `ref` answers `{ available }`. With no worker address or key the route answers 503 `{ error: "key not set", layer: "phone" }` and the screen shows no call panel (R-TEL-15, R-TEL-19; `src/telephony/place.ts`, `src/components/call/CallPanel.tsx`).
- **The first words.** A new call opens with a recorded notice (`src/telephony/notice.ts`, R-TEL-16): it is a machine, the call is a demonstration, zero reaches a person. It is joined to the front of the first turn, cannot be stopped by her voice, and is not saved with the question, so a call picked up on a new stream does not repeat it.
- **The signing check on a call.** A request with `flow: "signing"` (kept in the proof) makes a new call open `createSession(…, "signing", true)`; with none, the worker's `TEL_FLOW` decides, else the six terms alone. The app also sends `loanId`, the asking session's loan, which the worker checks against `LOANS` (400 when unknown), keeps in the proof and hands the call as `CallPlan.loanId`; a call no request named uses `TEL_LOAN`. A clause line is never a seed line, so it is always found by the hash of its words (R-TEL-35). The signing notice is left out of the audio because the call's own notice says it. Signing lines are found by the hash of their words under `public/audio-tel/signing/{lang}/`; a line with no recording is spoken by the guarded live voice, and a closing line that cannot be spoken becomes the person line. A recorded script line is played only when its words for this loan equal its words for the seed loan. A choice spoken over the question is not handed on as a choice (R-TEL-22). After a refusal, `POST /api/tel/call { token, revise: ref }` reaches the worker as `{ sessionId, revise }`; `reviseAndRing` runs `reviseSigningLoan` on the call's own record, writes the revised state under `call:open:{ref}`, locks `call:revised:{ref}`, and places a new call that opens on it (R-TEL-23). `CallView` adds `insurance` and `canRevise`.
- **Speaking.** A turn's lines are joined and sent as raw μ-law in messages of one second, followed by a checkpoint named for the turn's generation. The checkpoint coming back starts the wait for her answer; a checkpoint from an older generation is ignored, and one that never comes is assumed after a grace period. A second explanation, a read-back and an answer from the record have no clip: they are spoken from the server's text after the forbidden-speech check, within a time budget, and when that fails the recorded explanation and question are played instead (R-TEL-8).
- **Listening.** Frames feed the speech detector all the time. While Samjha speaks, 160 ms of speech that is still going, at least 800 ms into the line and louder than a phone echo, clears the carrier's buffer (R-TEL-9); a sound that has already stopped does not, and the line plays on. Speech that ended under the line is dropped (R-TEL-10). Her answer runs from just before her speech began to where the quiet began, and is cut at 20 seconds.
- **Silence, keys, hang-up.** Seven seconds of quiet after a question is handed to the judge as a silence, which is asked again and not counted; three in a row end the call with the line that a person will come (R-TEL-11). Key 1 repeats the question, 2 repeats the explanation, 0 asks for a person; no key passes a term (R-TEL-12). A hang-up seals the record as not finished (R-TEL-17).
- **Picking up.** The record under the store's `call:` prefix holds the session, the last lines and the outcome, and no number. When a stream ends while the call is up, Plivo runs the Redirect back to `answer`, which opens a new stream; the call goes on at the same question (R-TEL-13). When the check is over, `answer` returns a hang-up. That Plivo runs the Redirect has not been seen on a real call.
- **Tickets.** `answer` signs a ticket for the carrier's call id, good for one minute and one stream. The stream's `start` message must name the same call.
- **Store keys.** Each owner writes under its own prefix, listed as `STORE_PREFIX` in `src/app/api/_lib/store.ts`: `sess:`, `rec:`, `case:`, `call:`, `id:`, `lim:`.
- **Call limits and stalls.** A signed inbound answer reserves admission for the carrier’s call ID. A redirect keeps its original deadline. The worker checks admission again at WebSocket upgrade and refuses outbound streams that lost their request link. A stalled stream or judge ends the check. A brief nonverbal cue plays while an audio answer is being graded (R-TEL-23, R-TEL-25–27).
- **Inbound demonstration and callback queue.** A signed call in is the take-home number (`src/telephony/take-home-call.ts`, R-CALL-10, R-CALL-11, R-CALL-12, R-CALL-14) when the worker has a live voice and two recognisers. After the recording notice Samjha says it is an AI, asks her weekly instalment, and on a match reads her loan back and answers her questions from the record (`askRecord`). Two readings that disagree in topic or number are asked again. A wrong answer, or three unclear ones, says nothing of the loan and books a callback. Asking for a person or key 0 books a callback, and three silences of 7 seconds end the call. The loan is `TEL_LOAN`'s, else the seed loan. Without a voice or two recognisers, the call plays the six terms of the illustrative loan as a listen-only demo. Key 1 repeats the terms, key 2 recaps the figures, and key 0 asks for a person. Their caller ID is never used to select a loan. Pressing zero saves one request for that call. The app's officer callback queue uses a separate `TEL_OFFICER_CODE` and relays to the worker using `TEL_WORKER_KEY`. It shows the carrier reference, language and time. The queue lasts 30 days when the store retains it and is lost on a memory-store restart (R-TEL-29 and R-TEL-30).
- **Stage launcher.** `npm run stage:start` builds the standalone production app and starts it and the worker with their public addresses once both tunnels have been assigned. The local run file contains the two public addresses. `npm run stage:ready` checks the app tunnel and the app’s authenticated connection to the worker tunnel, including shared credentials, carrier, store and remaining calls (R-TEL-24).
- What has not yet been tried on a real call is listed in ADR 0011 under "Not yet tried".

The stage readiness check expects both configured speech keys for the live signing run. The setup screen gets the active store kind and its availability from `GET /api/health` under `store: { kind, available }`. Speech provider mode remains reported separately.

The setup screen at `/demo` can play the keyless Hindi phone simulation. The static `GET /api/tel/demo` returns the simulator's 8 kHz μ-law audio and timed turn summaries for the fixed illustrative call. The browser can play or seek within it. It is labelled as a simulation and uses no carrier or speech service (R-TEL-28).

The insurance-choice question and other source-backed signing clips use the approved Sarvam recording converted to the phone's 8 kHz format (R-TEL-31). They carry over the recorded voice used on the six terms. The terminal clips with no browser source remain independently recorded.

New outbound signing calls ask the app’s shared what-if, why, why-not, cost and insurance-reason questions (R-TEL-32). Keys 1 and 2 replay the open question, including the current what-if case after a nudge. Reconnection restores that recorded question and its case. If the current question cannot be played from its recording or the guarded voice, the worker asks for a person. A revised call states the new cost and asks only for the new cash in hand.

## Environment

All optional. `OPENAI_API_KEY`, `SARVAM_API_KEY`, `OPENAI_REALTIME_MODEL`, `SESSION_SECRET`, `SPEECH_GUARD` (`off` disables the server's watch on the call), `OPENAI_MODEL`, `MOCK` (`1` ignores every key). The phone worker's variables are listed in `docs/local-deploy.md`.

## Planned components

None of this is built unless a heading says so. It records where each planned requirement (`P-` IDs in `specs/requirements.md`) attaches to today's code, so the full product can be built without moving the parts that already work. `docs/product.md` describes the product. The type sketches below are proposals: they enter `src/core/types.ts` only together with this file, as the contract rule requires.

### What changes underneath: state

The store is decided in `docs/adr/0009-a-shared-store-on-upstash-redis.md`: Upstash Redis on the hosted app, in memory when there is no key. The selected store holds release claims, finished records and running phone calls. With no Redis variables, each process uses memory. A configured Redis store that cannot answer refuses the action with a named error (R-STORE-3 and R-STORE-4). Memory protects non-expiring release claims within a bounded reservation and refuses new ones once that capacity fills (R-STORE-5). The app's session travels in a signed token, and the loan is code (`LOANS`). Lender products, borrower profiles, payout accounts and helpline cases need the store. The running app check stays in the token. The phone worker keeps enough state to reattach a call (ADR 0011).

### Finished records

After a terminal turn commits, the app saves a record before returning the result. Retries of the same turn reuse the stored decision and record. The phone worker also saves a compliance record once a call ends, including hang-ups after the stream has disconnected. Its ID covers the check, channel, terms revision and outcome, so a changed check and its passed revision are separately visible. Its fact IDs come from the same loan fact order checked at release. The stored turn chain uses server-generated summaries instead of free-form transcripts. Its head and the record metadata are sealed together with a server-side key (R-REC-3 and R-REC-4).

### Illustrative document review

From compliance, the lender demo opens `/lender` with a supplied synthetic sanction-letter image. The operator can open labelled prefilled terms without keys. On the configured local stage, an operator with the dedicated officer code can ask the server to read the same image into candidate terms. It stores figures rather than the image, requires named confirmation after arithmetic validation, and saves the reviewed draft once (R-LOAD-15). Applying documents to a signing check, approving clause speech and binding payout accounts depend on versioned product data.

### Lender products (P-LOAD-*)

```ts
interface Product {
  id: string; version: number; lenderId: string;
  keyFacts: Loan;          // the six-fact floor, unchanged
  clauses: Clause[];       // approved lines only
  addOns: AddOn[];
}
interface Clause { id: string; lines: Record<Lang, string>; question: Record<Lang, string>;
  figures: number[]; concepts: string[]; approvedBy: string; approvedAt: string }
interface AddOn { id: string; kind: "insurance" | "other"; premium: number;
  explain: Clause; required: false }
```

- **Built for the finale (item 3 and 8).** `src/core/types.ts` adds `FactKind` (the nine kinds of P-FACT-1), `FACT_KIND` (each fact to its kind), `ClauseFactId` (`can_lose`, `others_owe`, `can_change`), `CheckFactId`, `MAX_CHECK_FACTS = 10` and `Clause`: a fact beyond the floor carried as data, with its own lines per language and concept word groups. `Loan` gains optional `cadence` (`week` when absent), `instalmentDate`, `clauses` and `payoutAccount` (bound into the signed session; release refuses a different account). `ReleaseRequest` gains optional `payoutAccount` and `documentId` (a confirmed sanction-letter review compared with the signed terms). A seeded loan with no clauses is the six-fact check exactly as before.
- `FactId` includes the floor and the supported clause IDs. The session follows `checkFacts(loan)`, with the six floor facts first and fixed (R-FACT-13, R-FACT-14, P-LOAD-2).
- Drafting is offline and approved by compliance. A model drafts `Clause` lines from the lender's documents, and a person approves them. Approved lines are pre-rendered by TTS like today's fixed lines, so `script-text.ts` becomes per-product data.
- Grading reuses the grader. A clause with figures goes through `numbers` and the deterministic check. One without goes through concepts and the meaning check, as the insurance fact does today.
- The record names `productId@version` (P-LOAD-5).
- Terms arrive through one loader interface with four sources (P-LOAD-6..9):

  ```ts
  type TermsSource = "lender_system" | "document" | "photo" | "spoken";
  interface LoadedLoan { loan: Loan; clauses: ClauseRef[]; addOns: AddOn[]; otherLoans: OtherLoan[];
    source: TermsSource; confirmedBy?: string; fetchedAt: string; termsHash: string }
  ```

  `lender_system` is an adapter per lender system, server only, like a provider. `document` and `photo` run a reader that proposes figures; nothing is usable until `confirmedBy` is set. `spoken` goes through the number parser and is never releasable.
- **Built for M11.** `src/app/api/_lib/record-lender.ts` holds versioned clause approvals keyed by a SHA-256 of each clause's lines and masked payout accounts. `POST /api/session` runs `boundLoan`, which drops unapproved clauses and binds the payout account into the signed loan. `POST /api/release` runs `lenderProblem`: a held clause, a payout account that differs from the bound one (request or stored `rec:payout:{loanId}`), or any figure that differs from a confirmed review (`documentId`) or the booked loan refuses release (R-LOAD-16..18).
- A pure check runs on every `LoadedLoan` before a token is issued: the six floor facts are present and the sums agree (P-LOAD-10, R-FACT-4). A clause with no approved line is dropped from the script, and blocks release when its kind must be asked (P-LOAD-11).
- `termsHash` goes into the token and the record. Release recomputes it from the lender's terms at that moment; a difference keeps the lock and names the changed facts (P-LOAD-12).
- The phone fetches the day's `LoadedLoan`s and pre-rendered lines before a meeting (P-LOAD-13), which is what R-OFF-1 plays from.
- The borrower profile (P-PICK-1) is a stored row: her name, her language, and the IDs of her active loans. The session token carries only her ID and language, as it carries the loan today.

### Typed facts (P-FACT-*)

```ts
type FactKind = "amount" | "schedule" | "cost" | "if_then" | "choice"
  | "others_owe" | "can_lose" | "can_change" | "rights";
// Clause gains: kind: FactKind; trigger?: "always" | "add_on" | "guarantor" | "top_up";
//               variants: Record<Lang, string[]>   // approved wordings of the question (P-MODE-7)
```

- **Kind picks the grader.** `amount`, `schedule` and `cost` go through `numbers` and the deterministic check. `if_then` with a figure does the same against a figure the server derives (the penalty for two missed weeks). `choice` uses the consent verdict below. The other four go through concepts and the meaning check, as the insurance fact does today. No branch in the reducer or grader names a loan type (P-FACT-1).
- **Building the script order.** `/api/session` takes the six-fact floor, then the product's clauses whose trigger matches her case, and stops at `MAX_ASKED_FACTS` (ten). Approved clauses left over go to `askRecord`, so she can still ask about them (P-FACT-2).
- **Figures.** A `Loan` is built only from the lender's loan system. Document text reaches the drafting step and nothing else (P-FACT-3).
- **Sum check (built).** Before issuing a token, `src/app/api/session/route.ts` uses `src/core/loan-validation.ts` to check cash in hand and repayment. A mismatch returns `422` with the failing sum; no token is issued (R-FACT-4).
- **Cost in rupees.** A derived figure, total repayment less cash in hand, asked after the total passes and graded by the number parser; after a revision the new cost is told, not asked (R-FACT-5).
- **Understanding questions.** Built in `src/core/understanding.ts` and run by the reducer, not a new `FactId` (R-FACT-8). A signing session opts in with `understanding: true` on `POST /api/session` (`CreateSessionRequest.understanding`), so a channel turns them on once it has their clips. `SigningProgress` carries `understanding`, the open `probe` (`why`, `cost`, `why_not`, `insurance_why`, with explanations given and uncounted tries), `notShown` and `insuranceReason`. While a probe or the what-if is open the turn engine asks no meaning model. What-if: the server derives the figure (₹50 a week times the weeks in the case) and the number parser grades it; it replaces the penalty question. `GET /api/samples?fact=penalty&phase=whatif` lists the officer's answers to that case (`whatif.<lang>.<kind>`), and the turn route accepts them only while the what-if is open. Why and why-not are read by fixed word rules; the echo check covers every line Samjha has spoken in the session; a bare yes or no, or a figure alone, is not a reason (R-FACT-9). With two recognisers both readings must show the reason.
- **Known misunderstandings.** A pure reading of her answer names the mistake (`full_amount`, `per_week`, `would_pay`). The mistake picks the explanation and the next case is a different one (R-FACT-10). No model writes a line or a figure.
- **What a miss does.** A what-if miss goes through the reducer as a miss on the penalty. An unclear reason after two explanations goes into `notShown` with the officer note "Reason not shown", and the check goes on; it never blocks release (R-FACT-11). After the insurance choice she is asked why, and her words are kept in `insuranceReason`, ungraded.
- **Contract for the understanding questions.** `CreateSessionRequest.understanding` (signing only) turns them on for one session, so each channel opts in once it has the clips. `SigningProgress` gains `understanding`, the open `probe` (`why`, `cost`, `why_not` or `insurance_why`, with the explanations given and the uncounted tries), `notShown` (questions whose reason was not shown, for a person who does not sell) and `insuranceReason` (her words, ungraded). The turn engine asks no meaning model while a probe or the what-if is open (`whatIfOpen`), and takes `whatif.*` sample answers only while the what-if is open.
- **Her own description of a loan.** A separate route with no session token, no ledger for a lender and no release path. Every answer carries the unverified line (P-FACT-7).

### Need, outcomes and modes (P-NEED-*, P-OUT-*, P-MODE-*)

```ts
type SessionStatus = "active" | "passed" | "changed" | "declined"
  | "branch_review" | "voided" | "could_not_run";   // "not yet understood" is today's branch_review
interface StatedNeed { purpose: string; amount: number | null; user: string; repayer: string }
```

- **Stated need.** The four answers are a stored row keyed by borrower, written before sanction. `/api/session` copies them into the token so the check can compare the sanctioned amount with what she said (P-NEED-1, R-NEED-2). They are kept as text and never graded.
- **Household total.** One more `amount` step. Its figure is supplied by the lender and bound into the token like the loan (P-NEED-3).
- **Repaying another loan, and lender count.** The purpose answer is tagged `repays_loan` by a keyword pass and kept in her words. The lender count is one more figure the lender supplies, bound into the token and spoken with the household total (P-NEED-6).
- **Changed.** `changed` is terminal for the session. The fresh session receives the earlier ledger's passes for every fact whose figures are equal, and asks the rest (P-OUT-2). `/api/release` refuses every status but `passed` (P-OUT-1).
- **Turned down.** A lender decision of `declined` on the application closes the stated-need row and queues nothing. Her line answers with a fixed approved line (P-OUT-8).
- **Disputed fact and blocking question.** Both are intents found before grading, as her mid-flow questions are today (R-FAIL-5). They set a hold on the session that only a signed branch entry clears (P-OUT-4, P-OUT-5).
- **Pause.** The token already carries the state. Resuming within seven days needs the token stored against her profile, which is part of the store (P-OUT-7).
- **Modes** are inputs to the script-order builder, not new reducers. `urgent` keeps the floor and defers the rest to the private call. `repeat` drops facts whose figures equal her last passed record, unless the server's draw picks her for a full check. `group` marks shared facts as spoken, not asked (P-MODE-1, P-MODE-2, P-MODE-3).
- **Rounded totals.** A change to the deterministic grade for `amount` facts of ₹10,000 or more that are not the instalment. It amends R-GRADE-3 and needs new grading eval cases in all three languages (P-MODE-5).

### Privacy, the five-minute cap and no signal (P-PRIV-*, P-MODE-8, P-OFF-*)

- **Headset.** The check screen refuses to start a group-meeting session while audio output is the loudspeaker. The browser reports the output route with the session request (P-PRIV-1). Steps tagged `private` in the script order are dropped from a session that has no headset and added to the private check (P-PRIV-2).
- **The cap is a script-order rule, not a timer.** For `mode: "group"`, the builder emits only the notice, the six facts, the add-on steps and the amount question. Everything else is assigned to `need` or `private_check`. Nothing is cut off mid-answer (P-MODE-8).
- **Offline.** The keyless recorded path already plays pre-rendered lines with no model. Offline mode reuses it. A service worker (`public/sw.js`, production builds only) caches pages and `/_next/` network-first and the recorded lines cache-first, never `/api/*`, in a cache named by the build. With no signal the recorded check plays each remaining `ask.<fact>` line and seals her answer with AES-GCM under a non-extractable device key, both kept in IndexedDB (`src/client/offline-store.ts`). When the network returns the answers are posted to `/api/turn` in order; one held for a fact the server is no longer asking is dropped and asked again live (`src/client/offline-sync.ts`). The reducer is unchanged (R-OFF-1, R-OFF-2, R-OFF-4). Each held answer is posted with the device's `heldAt`, and each graded held answer is listed in `SessionState.offlineHeld` and flagged in the sealed record and compliance view (R-OFF-5). Planned: a miss on an offline turn does not add to the failure count (P-OFF-3).

### Add-on consent (P-CONSENT-*)

The illustrative signing flow includes one optional deducted insurance decision after coverage and the other floor terms. An unambiguous refusal stays locked as changed; only the latest branch revision drops the premium and asks the changed cash amount. Both speech recognizers must agree on a voiced choice. Declining the loan records only the fact of that refusal for that utterance. These are R-CONSENT-8..10 and R-OUT-9..10. The generalized lender policy remains planned:

- **New steps.** Each add-on gets two steps in the script order: `addon_explain:<id>`, graded like insurance, then `addon_consent:<id>`.
- **Consent verdict.** It is `chosen | not_chosen | unclear`. A deterministic pass runs first: a negation beside the add-on ("नहीं चुना", "ज़बरदस्ती", "पता नहीं था") is `not_chosen`, and no model can override it, as with `contradictions` today. A bare yes is `unclear` (R-GRADE-7). The meaning check then decides between `chosen` and `unclear` for a free answer.
- **Not chosen stops the add-on, not the check.** `not_chosen` does not fail the session. It marks the add-on, and release refuses while any add-on is `not_chosen`, until a signed branch entry says it was removed (P-CONSENT-3). This extends R-REL-2's checks in `/api/release`.
- **Deducted and required add-ons.** Each add-on in the loan data carries `deducted` (rupees taken from the loan, or zero) and `required`. A non-zero `deducted` is spoken in the consent line and checked by the output guard like any other figure (P-CONSENT-6). A `required` add-on skips `addon_consent` for a fixed line saying it is required and may be bought from any provider; its verdict is `required`, which release accepts and the compliance counts report apart from `chosen` (P-CONSENT-7).
- **Voiding.** The coaching detector applies unchanged (P-CONSENT-4).
- **Reporting.** Results reach compliance through the store as branch and product counts only. Officer IDs are never written into the consent report (P-CONSENT-5).

### Identity and liveness (P-ID-*)

```ts
interface IdentityProvider {
  name: ProviderName;
  faceMatch(input: { frame: Blob; kycRef: string }): Promise<{ score: number; ok: boolean | null }>;
  lipSync(input: { video: Blob; clipStartMs: number; clipEndMs: number }): Promise<boolean | null>;
  speakerIs(input: { audio: Blob; enrolledId: string }): Promise<number | null>;
}
```

- **Server-picked moments.** `/api/session` puts a random schedule of frame turns into the signed token. When a turn is on that schedule, `/api/turn` returns `wantFrame: true`, and the next answer must carry a frame captured in that answer's window. The browser never decides when (P-ID-2).
- **Officer enrolment.** This is the `CoachingDetector` seam, which already receives the answer audio. A speaker-verification detector compares the clip against the officer's enrolled voice and returns evidence that voids the attempt, as R-FAIL-4 does today (P-ID-5).
- **Random phrase.** It is one more script step with a phrase the server draws per session, graded by word overlap, not by meaning (P-ID-4).
- **No key, no failure.** A missing provider, a refusal or a `null` result never fails a check. It records `identity: "not_checked" | "refused" | "review"`, and `review` routes the session to branch review (P-ID-6). The keyless rule holds: without a provider the flow completes, and the record says identity was not checked.
- **Storage.** The record keeps scores and frame hashes, not images (P-ID-7).
- **The reference is the lender's.** `kycRef` points at a photo from the lender's own check. With none, `/api/session` issues a token that can run the explanation and cannot be released (P-ID-8).
- **One voice.** `speakerIs` is also run against her own first graded answer, so a change of speaker voids the attempt without any enrolment of her voice beforehand. For the finale that first answer is held in the store as a clip for the length of the session and deleted when it ends (ADR 0009). The embedding lives in memory for the request and is never written to the token, the ledger or the store (P-ID-9, P-SAFE-4).
- **Under the lender's rules only.** `faceMatch` takes a `basis: "lender_photo" | "aadhaar_face"`. The first compares against the photo the lender holds. The second hands the frame to the lender's own Aadhaar authentication and receives yes or no. There is no adapter that compares against anything else (P-ID-13).
- **Identity case.** The record carries `identityCase: "camera" | "no_camera" | "remote"`. `no_camera` and `remote` add a release condition: a signed private-call or check-back entry must exist (P-ID-10, P-ID-11).
- **Adapters.** None is chosen for a pilot. `faceMatch` runs under the lender's own identity rules; `lipSync` and `speakerIs` would be self-hosted models. Costs and sources are in `docs/pitch-sources.md`.
- **Liveness.** In a check on the officer's phone, one liveness check runs before the first graded answer. The server draws the challenge, the browser returns measurements, and the server decides. A failed or abandoned check records `identity: "review"` (P-ID-14).
- **Built for the finale (R-ID-15..18).** `POST /api/identity/challenge` answers `{ challenge: { id, turn: "left"|"right", order, issuedAt, expiresAt }, ticket }`, the ticket HMAC-signed and valid two minutes. `POST /api/identity/result` takes `{ outcome: "measured", ticket, samples: [{ phase: "rest"|"turn"|"mouth", yaw, jaw }] }` or `{ outcome: "refused"|"no_camera"|"model_failed" }`, at most 32 KB and no other field, spends the ticket once, and answers `IdentityResult` (`case`, `next: "continue"|"person"`, `headTurn`, `mouthMovement`, `faceMatch: "not_matched"`). The phone runs MediaPipe Face Landmarker from `public/identity/` (about 13.5 MB: SIMD wasm 9.6 MB, model 3.8 MB).
- **Finale shape.** For 13 December 2026 only the random phrase, liveness and mouth movement are built, measured on the phone with no cloud service. There is no face match and no voice comparison. `docs/adr/0012-identity-signals-on-the-device-no-aws.md` says what that does not prove.
- **Identity in the session.** `SessionState.identity?: IdentityOutcome` (`src/core/types.ts`) carries the camera liveness result: `case` (`live`, `doubtful`, `refused`, `no_camera`, `model_failed`), `next` (`continue` or `person`), `headTurn`, `mouthMovement`, `faceMatched: false` and `challengeId`. `CreateSessionRequest.identity?` is the signed result from the identity route; `/api/session` verifies it and copies it in. Absent means no camera step was run. It is advisory: `next: "person"` asks for branch review and never fails or blocks release (ADR 0012).
- **Identity in the sealed record (R-REC-5).** The record seal covers an optional identity summary with `case`, `next` and `faceMatched: false`. Compliance shows the outcome and counts `next: "person"` by branch and product separately from signing outcomes. A record without the summary still verifies and displays “No camera step recorded”.
- **Offline provenance in the session.** `SessionState.offlineHeld?: OfflineHeldAnswer[]` (`src/core/types.ts`) lists answers the phone held offline and `/api/turn` graded on reconnect: `factId`, the device-reported `heldAt` (ISO 8601, or `unknown` when the device sent no valid time) and the server's `gradedAt`. `/api/turn` accepts an optional multipart `heldAt` and adds an entry only for an answer it grades. The field is descriptive: it is flagged in the sealed record and compliance view, never clears a fact and never blocks or allows release by itself (R-OFF-5).

### Payout and check-back (P-PAY-*)

- **Payout lock.** The payout account is verified by the lender's own system before the session starts and is bound into the signed token at `/api/session`. The release response names it. No later request can change it (P-PAY-1).
- **Check-back.** The 30-day check-back is run by the lender's non-sales team. Samjha supplies the call list and the questions, and appends the result as a signed entry to the same record (P-PAY-2). The phone channel can make that call.

### Voice receipt and private call (P-CALL-*)

- **Receipt.** The helpline's phone line, answering `askRecord` for a fixed set of questions with no action intents (P-CALL-1). Its approved lines, identity question (her instalment) and person and done words are pure code in `src/core/take-home.ts` (R-CALL-10, R-CALL-11, R-CALL-12).
- **Private call.** An outbound call over the phone channel and the same guard. Its questions are script steps with their own approved lines. Each answer is a signed entry in her record, and anything but a confirmation opens a case for the team that does not sell (P-CALL-2, P-CALL-3, P-CALL-4).
- **Channel.** The call goes out on the lender's 1600-series number, with automated calling declared to the telecom operator by the lender. A WhatsApp call is placed only when Meta's call permission for her number is granted (P-CALL-2).
- **Free exit.** The product carries `freeExitDays`, which must be at least three for a session to start. The private check is scheduled inside it, and the signing script speaks it as one of her rights (P-CALL-7).
- **No phone of her own.** The same script runs on a staff member's device in person, with a headset, as a session whose `channel` is `in_person` (P-CALL-5).
- **Permission.** Her spoken answer at signing is a ledger entry. The outbound dialler reads it before every call, and a withdrawal on her line is a later entry that overrides it (P-CALL-6).
- **A closed list of outbound contacts.** The dialler accepts four reasons: `private_call`, `changed_facts`, `case_update`, `closure`. Any other reason is refused in code, so P-HELP-9 and P-HELP-15 hold whatever a prompt says. The output guard's list of forbidden asks applies to every call.

### Demonstration complaints

After a completed app check, the borrower can report an extra charge by voice or text. `POST /api/cases` uses the check's signed token, creates a short-lived draft for the amount, and asks for a clear yes. It returns a demonstration reference, the grievance desk and a due date 30 calendar days after filing. The draft ID makes confirmation retries idempotent (R-HELP-21).

The complaint is stored as a sealed addendum to the verified check. Compliance lists only verified addenda for the selected check. The original ledger stays available unchanged. The demo routes to a desk queue without naming a recipient or sending an external message (R-HELP-22).

### Demonstration follow-ups

The operator panel in compliance can record a closed-choice grievance decision on a verified complaint. A separate request can ring the configured test phone through the authenticated worker. The worker claims a stable notification ID bound to the case decision before it rings. It issues fixed, guarded decision wording and ends the call after playback. The same operator can start a demonstration 30-day check-back for a passed record and transcribe the reported answers. Both events are sealed against their source record (R-HELP-23 and R-PAY-6).

The decision call needs a configured worker and phone service. Manual check-back answers are recorded through the operator panel. The demo does not schedule check-back calls or send anything to a real lender.

### Helpline (P-HELP-*)

- **Phone line, finale shape.** For 13 December 2026 the private call does not reach the realtime model. The phone worker places it through Plivo and plays only issued lines; each answer goes to the same two recognisers and the grader, and anything but a plain yes opens a case (P-CALL-2, P-CALL-3, P-CALL-4).
- **Phone line.** The phone channel of ADR 0011: our own worker, with no model on the line. In a pilot her caller number finds her loans in the store, and if she has several, the loan is confirmed by voice.
- **Answers** are `askRecord` today (R-ASK-*).
- **Actions.** Each action is a case with an intent:

  ```ts
  type HelplineIntent = "complaint" | "harassment" | "agent_check" | "insurance_claim" | "repayment_difficulty" | "callback";
  interface HelplineCase { ref: string; intent: HelplineIntent; loanId: string; openedAt: string;
    dueBy: string; status: "open" | "decided"; decidedBy?: string }
  ```

  An intent is found first by keywords, as Ask does today, then by the meaning check. It is filed only after Samjha reads back what it will file and she confirms. Each case is a signed, hash-chained entry (P-HELP-8). It reaches the lender's grievance desk through an adapter (webhook or email). `dueBy` is 30 days from filing (P-HELP-3).
- **Caller identity.** Her caller number finds her profile, then one question drawn from her record is graded by the deterministic parser. No voice sample is stored or compared (P-ID-12).
- **Routing.** A fixed table maps each `HelplineIntent` to a desk. The adapter refuses a case whose desk contact is the person named in it (P-HELP-14).
- **Crisis.** A deterministic keyword pass for self-harm and danger runs on every reading of her speech, on the helpline and in a check, before intent matching. A hit ends the current step, plays one approved line with the crisis number from the product's data, and queues a human callback marked urgent. The case goes to the non-sales desk and the routing table refuses the recovery desk for it. The keyword list needs native-speaker review in each language, and a miss is the failure that matters (P-HELP-18).
- **Threats, money demands and waivers.** Three more `HelplineIntent` values. Each maps to approved lines, never to model text. A waiver question reads the balance and a `waiver` field from the lender's ledger (P-HELP-19, P-ASK-8).
- **Closure reference.** The closure contact carries `closureRef` and `closedOn` from the lender's system, and `askRecord` can repeat them (P-HELP-20).
- **Following up.** A scheduled job reads open cases. Three days before `dueBy` it reminds the desk. On a decision it queues a `case_update` contact to her. Past `dueBy` with no decision, it queues the same contact with the Ombudsman line (P-HELP-16, P-HELP-17).
- **Her questions.** `askRecord` grows from the six facts to every approved clause. A model ranks which clause answers, and the line spoken is the approved one. "Required or not" reads `AddOn.required`. A comparison computes the cost in rupees of each loaded product for her stated amount with the same pure functions as the check (P-ASK-5, P-ASK-6, P-ASK-7).
- **Never asks, never collects (P-HELP-9).** This is enforced in the output guard, not left to the prompt. `speechFault` gains a list of forbidden asks (OTP, PIN, paise bhejo, payment links), so any line containing one is cut the way a stray figure is. The helpline has no outbound-call path for repayment.

### Limits on the record (P-SAFE-*)

- **Scope line.** `Turn` records already name the fact. The sealed record gains a header listing the facts asked, the product version and a fixed statement that it waives no right (P-SAFE-1).
- **Every attempt is numbered.** The store assigns `attempt` per borrower and loan when a session token is issued, before any answer. Sessions are append-only. A passed record carries the count of earlier attempts, and the compliance view lists gaps (P-SAFE-9, P-COMP-5).
- **No export path.** The store exposes records to the compliance view, the grievance desk and her own line. There is no interface for collections, marketing or scoring systems (P-SAFE-3).
- **Data in India.** Each provider adapter declares its processing region. `/api/session` refuses to start a session that is not a demonstration when any selected adapter's region is outside India. Today's OpenAI adapters are outside, so today's sessions stay demonstrations (P-SAFE-5).
- **Consent.** The recording notice is the first script step, with its own approved lines. A no ends the session as `could_not_run`. Withdrawal is a helpline intent that writes a ledger entry and stops the outbound dialler (P-SAFE-6, P-SAFE-7).
- **Retention.** The store deletes audio at the period the product names, and keeps the hash-chained text record (P-SAFE-8).

### Compliance view (P-COMP-*)

`/compliance` loads sealed demonstration records on request. It groups them by branch and product, with outcomes, coaching flags, add-ons not chosen and the median of the server-stamped durations. The Record lane labels the known gold and bank fixtures by their loan IDs and retains that label on a signed revision with the matching suffix. Existing records keep their sealed labels. It counts seeded examples separately (R-COMP-6 and R-COMP-7). `/api/compliance` exposes the same summary for the end-to-end check.

`POST /api/compliance/verify` takes a record ID, a zero-based turn index and replacement words. The server checks a copy against the original chain and seal. It returns whether the copy verifies and the first affected turn index, without writing the copy (R-COMP-2).

Identity flags, most-missed facts and near-identical consent flags remain planned (P-COMP-1, P-COMP-3 and P-COMP-4).

### Order and ADRs

The order of work is in `specs/tasks.md`. `docs/adr/0007-people-decide.md` records the rule all of the above follows: checks route to people, and nothing automated blocks her or chases her.

## Decisions

`docs/adr/0002` is superseded by `docs/adr/0005-guarded-realtime.md`. `docs/adr/0006-server-watch-on-the-call.md` adds the server's watch on the call. `docs/adr/0007-people-decide.md` sets the rule for the planned consent, identity and helpline work. `docs/adr/0008-web-app-now-android-module-for-a-pilot.md` keeps the client a web app through the finale and plans an Android module inside the lender's app for a pilot.
