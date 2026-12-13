# src/telephony

The phone channel. A call is a second way into the same check. Why it is built this way: `docs/adr/0011-the-phone-channel-on-plivo-with-our-own-orchestrator.md`. What to build next: `specs/lanes/phone.md`.

- No model speaks on a call. Only audio the server issued is sent: a recorded clip, or guarded speech made from text the server composed (R-TEL-8).
- There is no second judge. An answer goes to `gradeTurn` in `src/app/api/_lib/turn-engine.ts` with `channel: "phone"` (R-TEL-1, R-TEL-5). Nothing is graded here.
- `call-flow.ts`, `signature.ts`, `ticket.ts`, `plivo.ts`, `outbound.ts`, `audio.ts` and `vad.ts` are pure: no network, no clock, no `process.env`. Time arrives inside events, counted in audio frames. `call.ts` runs one call behind a `Line`; `worker.ts` is the only file that touches a socket.
- Change behaviour in the flow first, with a case in `sim.test.ts`. `npm run tel:sim -- hi hard` prints a whole call.
- A call in, with no request named, is the take-home number (`take-home-call.ts`) when the worker has `OPENAI_API_KEY` speech and two recognisers, else the listen-only `inbound-demo.ts`. Its wording and identity rule live in `src/core/take-home.ts`. Caller ID never selects the loan: `TEL_LOAN` does.
- A phone number is personal data. Never log it, never put it in a URL, never write it in full to the record or the store. Mask it where it enters (`maskNumber`).
- Audio is 8 kHz μ-law: one byte a sample, 160 bytes a 20 ms frame. Convert with `audio.ts`. Do not add a codec dependency.
- Clips are generated, never edited. `node scripts/telephony-audio.mjs` rewrites `public/audio-tel/` and `evals/fixtures/tel/` from the app's recordings. It needs ffmpeg. Signing lines land in `public/audio-tel/signing/{lang}/`, named by the hash of their words: when the Check lane rewords a line, run the script again or the call falls back to the live voice. Three closing lines ("chosen", "declined", "review") have no source in the app's recordings; `npm run tel:closings` records them straight into that folder, and `clips.test.ts` fails when one is missing.
- A real call costs money and rings a real phone. Place one only when the person you work for asks, and only to the test phone named in `CALL_TEST_TO`.

After an approved signing recording is replaced with the same words, re-encode the phone clip too. The filename identifies the words, so a voice-only change keeps the filename. The Hindi, Bhojpuri and Maithili phone signing questions use the approved Sarvam sources from PR #74.

The non-private need clips use the Sarvam sources in PR #88. The gold and bank clause explanations and questions use the matching WAVs from `9e744c0` on `check/loans-audio`. With those source WAVs in `public/audio/signing/`, `scripts/telephony-audio.mjs` converts them to the committed phone format. Keep `PRIVATE_LINES` from `src/core/need.ts` out of public clips. The wording still awaits native-speaker review.

## Running it

| Task | Command |
|---|---|
| A whole call with no keys, printed | `npm run tel:sim` (add `-- bho hard` for another language and a rougher caller, `-- hi signing` for the signing check and its second call) |
| The worker | `npm run tel:worker` (port 8787; `PORT` changes it) |
| Time a turn, from her last sound to Samjha's first | `npm run tel:latency -- hi` (keyless; `--live` uses the real recognisers and costs money) |
| Re-cut the phone clips after any render | `node scripts/telephony-audio.mjs --force` (needs ffmpeg; trims leading silence) |
| Render the branch-contact clips for a failed callback request | `node scripts/telephony-audio.mjs --callback-unavailable` (offline, needs eSpeak NG 1.52 and ffmpeg; uses the Hindi voice for the three Devanagari scripts) |
| Record the gold and bank loans' lines as phone clips (paid; ask first) | `envkit run -- npx tsx scripts/tel-loan-clips.ts` (Sarvam, Samjha's voice, straight to `public/audio-tel/signing/`; skips clips that exist) |
| Render the notice clips again (paid; ask first) | `npm run tel:notice -- --force` |
| Record the signing check's closing lines again (paid; ask first) | `npm run tel:closings -- --force` (OpenAI, the worker's live voice) |
| Ring it from the app's setup screen | start the worker and `npm run dev` with `TEL_WORKER_URL` and `TEL_WORKER_KEY` set |
| Ring the test phone (only `CALL_TEST_TO`) | `TEL_PUBLIC_URL=https://… npm run tel:call -- hi` |
| Is it up, and is the carrier key set | `curl http://127.0.0.1:8787/healthz` |
| The worker as a container | `docker build -f scripts/tel-worker.Dockerfile -t samjha-tel .` then run it with the variables below |

The worker reads `TEL_FLOW` (`signing` makes a call that no request named run the signing check), `TEL_LOAN` (a loan id from `LOANS`, such as `loan-meena-003` for gold or `loan-kavita-004` for bank, for a call no request named; a call from the app runs its session's loan), `PLIVO_AUTH_TOKEN`, `TEL_PUBLIC_URL` (the https address Plivo reaches it at, with no trailing slash; signatures are checked against it), `SESSION_SECRET`, `OPENAI_API_KEY` (speech for lines with no clip; without it the recorded line is used), `TEL_TTS_MODEL`, `TEL_TTS_VOICE` and `TEL_STRICT_STREAM` (`1` refuses a stream whose upgrade Plivo did not sign). A call from the app also needs `TEL_WORKER_KEY` (any long random value; unset, the `/tel/call` routes do not exist), `PLIVO_AUTH_ID`, `PLIVO_FROM_NUMBER` and `CALL_TEST_TO` (the one phone it rings) on the worker, and `TEL_WORKER_URL` (the worker's address) with the same `TEL_WORKER_KEY` on the app. For a real call, the Plivo application's answer address is `{TEL_PUBLIC_URL}/tel/answer/hi` (or `bho`, `mai`) and its hang-up address is `{TEL_PUBLIC_URL}/tel/hangup`, both POST.

## Seen on real calls

Three calls on 13 December 2026 to the team's test phone, through a Cloudflare tunnel (`npm run tel:call -- hi`), with real recognisers. Only event types, timings, levels and verdicts were kept.

- The answer webhook's V3 signature verified against `TEL_PUBLIC_URL`, and so did the stream's upgrade request behind the tunnel. `TEL_STRICT_STREAM=1` works there.
- `start.callId` was the webhook's `CallUUID`: the ticket's call check passed.
- An outbound call carries its own answer address, so a test call needs no change to the number's Plivo application.
- **Call 3 passed all six terms by voice alone in 3 minutes 18 seconds.** Samjha was never cut off. An answer was graded 2 to 5 seconds after she stopped. After the last line the record was sealed `passed` and the carrier's hang-up arrived 2 seconds later.
- Her voice on the line measured 0.08 to 0.12 (RMS, 0 to 1), above the 0.05 bar that applies while Samjha speaks.
- Call 2, before the fixes, is why that bar and the 800 ms hold exist: sounds that were not her stopped Samjha again and again, once 0.3 seconds into the first line, and what followed was graded as her answer and counted. Since then an answer over Samjha's line can pass but is never held against her.
- Noise cancellation was on for call 3 only, together with those fixes, so which of them did the work is not separated.
- The recognisers disagreed three times in a row on the insurance term and she was asked to say it again each time. That is the judge's guard, not the phone.

### Stage stack rehearsal

This rehearsal used the earlier inbound six-term check. The listen-only inbound demo, the new signing clips and decision announcements have only simulated carrier evidence.

On 13 December 2026, the production stage stack accepted a real inbound Hindi call on the team's Plivo demo line. Plivo verified the signed stream. A manual stream cut through the carrier API caused the Redirect to run and the worker resumed at cash in hand with a second signed stream. The initial notice did not repeat. That call lasted 3 minutes 12 seconds from answer webhook to hang-up.

The inbound and app-initiated outbound calls each passed the six terms by voice. Speaking over playback stopped the line and a continued answer passed. The outbound run lasted 2 minutes 33 seconds from answer webhook to hang-up. Audio-clock time from grading start to verdict for clean passed turns ranged from about 2.1 to 4.6 seconds on the two calls. This is a worker measurement, not time measured at the phone speaker.

The tester reported hearing the insurance choice and replying no. The outbound worker recorded an empty answer window, kept the choice pending and did not start a revised call. Keys 0, 1 and 2 still need live confirmation. The phone stack used local memory. In separate automated production processes, a disabled store refused compliance reads, a disabled carrier refused a ring, and disabled speech providers left the recorded refusal and revision available.

### Understanding questions on signing calls

`npm run tel:sim -- hi signing` exercises refusal and revision with the Sarvam prompt recordings converted from PR #74. The six single-recogniser consent readbacks were converted from Check audio commit `9e744c0`. The case tests use recorded what-if answers and transcript fixtures for the other understanding answers. The simulator's time includes recorded prompts and synthetic pacing. Native-speaker review and stage phone timing remain.

Still not observed: the carrier's `stop` message format, a speakerphone, and a call from a noisy room.

## Plivo's wire format

Read from Plivo's documentation on 12 December 2026. The pages are not yet listed in `docs/pitch-sources.md`. Where "Seen on real calls" above and this section differ, the calls win. "Not confirmed" means the pages are silent or disagree. Treat it as unknown until a real call shows it, then correct this file.

The XML the answer route returns:

```xml
<Response>
  <Stream bidirectional="true" keepCallAlive="true" audioTrack="inbound"
          contentType="audio/x-mulaw;rate=8000">wss://HOST/tel/stream/hi/TICKET</Stream>
  <Redirect method="POST">https://HOST/tel/answer/hi</Redirect>
</Response>
```

- Set `contentType` yourself. The pages disagree on its default.
- The worker also sets `noiseCancellation="true"` (level 85 by default, range 60 to 100). The pages name no charge for it. It filters background noise; it is not described as removing an echo of our own line.
- With `keepCallAlive="true"`, the XML after the stream runs only once the stream disconnects. A real stage call on 13 December confirmed that the Redirect ran after a deliberate stream cut.
- The stream's address may carry a path, up to 2,048 characters. That a query string survives is not confirmed, so the ticket goes in the path.
- Plivo retries a failed first connection twice.

Plivo to us, as JSON text messages:

| `event` | Fields |
|---|---|
| `start` | `sequenceNumber`, `start.callId`, `start.streamId`, `start.accountId`, `start.tracks`, `start.mediaFormat.encoding`, `start.mediaFormat.sampleRate`, `extra_headers` |
| `media` | `sequenceNumber`, `streamId`, `media.track`, `media.timestamp` (milliseconds, as a string), `media.chunk`, `media.payload` (base64). About 20 ms a message. |
| `dtmf` | `sequenceNumber`, `streamId`, `dtmf.digit`, `dtmf.track`, `dtmf.timestamp` |
| `playedStream` | `sequenceNumber`, `streamId`, `name`. The checkpoint of that name has been played. |
| `clearedAudio` | `sequenceNumber`, `streamId` |
| `stop` | Named in the pages; its JSON is shown nowhere. Not confirmed. Treat a closed socket as the end too. |

Us to Plivo:

| `event` | Fields |
|---|---|
| `playAudio` | `media.contentType` (`audio/x-mulaw`), `media.sampleRate` (8000), `media.payload` (base64 of raw μ-law, no WAV header) |
| `checkpoint` | `streamId`, `name` |
| `clearAudio` | `streamId` |

- A message is at most 64 KB. Keep each at 16 KB of base64 or less. The playback queue holds about 60 seconds. Audio sent ahead of real time is queued; sent too fast, it overflows.
- `extraHeaders` reach us as one string, `extra_headers`, inside `start`, `media` and `dtmf`. Its separator differs between pages. Do not rely on it.

Signatures:

- A webhook carries `X-Plivo-Signature-V3`, `X-Plivo-Signature-Ma-V3` and `X-Plivo-Signature-V3-Nonce`. The signed string is the full URL; for a POST, the POST parameters sorted by name, each written as name then value, are appended; then a full stop and the nonce. It is an HMAC-SHA256 with the auth token, in base64. With several live tokens the header holds several signatures separated by commas.
- The WebSocket upgrade is signed with the same headers. Plivo's SDK signs the stream's own `wss://` address as a GET, and `signature.test.ts` holds its fixtures. Whether the address Plivo signs is the one we see behind a proxy is not confirmed, so the worker records the result and refuses on it only with `TEL_STRICT_STREAM=1`.

Calls over REST, with basic auth from the auth id and token:

- Place a call: `POST /v1/Account/{id}/Call/` with `from`, `to` and `answer_url`, and usually `answer_method`, `hangup_url`, `ring_timeout` and `time_limit`. It returns `request_uuid`.
- The answer route receives `CallUUID`, `RequestUUID`, `From`, `To`, `Direction`, `Event` and `CallStatus`. That `CallUUID` equals `request_uuid` is not confirmed. Key the call on what the answer route receives, and tie the request to its session with our own id in the answer address's path.
- Hang up: `DELETE /v1/Account/{id}/Call/{call_uuid}/`. With no call id that address hangs up every call on the account. Never build it without one.
- The XML must come back within 15 seconds.

India:

- `from` must be an Indian number rented on the account, and both legs of the call must be in India.
- Cold calls are not allowed. Keep proof that the person asked for the call.
- The account allows 2 new calls a second and 50 at once.
