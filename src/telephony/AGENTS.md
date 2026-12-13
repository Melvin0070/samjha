# src/telephony

The phone channel. A call is a second way into the same check. Why it is built this way: `docs/adr/0011-the-phone-channel-on-plivo-with-our-own-orchestrator.md`. What to build next: `specs/lanes/phone.md`.

- No model speaks on a call. Only audio the server issued is sent: a recorded clip, or guarded speech made from text the server composed (P-TEL-8).
- There is no second judge. An answer goes to `gradeTurn` in `src/app/api/_lib/turn-engine.ts` with `channel: "phone"` (R-TEL-1, R-TEL-5). Nothing is graded here.
- Everything in this folder except the socket handler is pure: no network, no clock, no `process.env`. Time arrives inside events. That is what lets a whole call run in a test.
- A phone number is personal data. Never log it, never put it in a URL, never write it in full to the record or the store. Mask it where it enters.
- Audio is 8 kHz μ-law: one byte a sample, 160 bytes a 20 ms frame. Convert with `audio.ts`. Do not add a codec dependency.
- Clips are generated, never edited. `node scripts/telephony-audio.mjs` rewrites `public/audio-tel/` and `evals/fixtures/tel/` from the app's recordings. It needs ffmpeg. Add `--trim` to cut the lines' leading silence (not the sample answers').
- A real call costs money and rings a real phone. Place one only when the person you work for asks, and only to the test phone named in `CALL_TEST_TO`.

## Plivo's wire format

Read from Plivo's documentation on 12 December 2026; the pages are listed in `docs/pitch-sources.md`. "Not confirmed" means the pages are silent or disagree. Treat it as unknown until a real call shows it, then correct this file.

The XML the answer route returns:

```xml
<Response>
  <Stream bidirectional="true" keepCallAlive="true" audioTrack="inbound"
          contentType="audio/x-mulaw;rate=8000">wss://HOST/api/tel/stream/TICKET</Stream>
  <Redirect method="POST">https://HOST/api/tel/answer</Redirect>
</Response>
```

- Set `contentType` yourself. The pages disagree on its default.
- With `keepCallAlive="true"`, the XML after the stream runs only once the stream disconnects. That a Redirect placed there runs is not confirmed.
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
- The WebSocket upgrade is signed with the same headers. Its exact signed string is not confirmed.

Calls over REST, with basic auth from the auth id and token:

- Place a call: `POST /v1/Account/{id}/Call/` with `from`, `to` and `answer_url`, and usually `answer_method`, `hangup_url`, `ring_timeout` and `time_limit`. It returns `request_uuid`.
- The answer route receives `CallUUID`, `RequestUUID`, `From`, `To`, `Direction`, `Event` and `CallStatus`. That `CallUUID` equals `request_uuid` is not confirmed. Key the call on what the answer route receives, and tie the request to its session with our own id in the answer address's path.
- Hang up: `DELETE /v1/Account/{id}/Call/{call_uuid}/`. With no call id that address hangs up every call on the account. Never build it without one.
- The XML must come back within 15 seconds.

India:

- `from` must be an Indian number rented on the account, and both legs of the call must be in India.
- Cold calls are not allowed. Keep proof that the person asked for the call.
- The account allows 2 new calls a second and 50 at once.
