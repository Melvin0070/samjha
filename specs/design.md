# Samjha design (v2, guarded realtime)

## Principle

The realtime model is the voice. The server is the judge. The model holds the conversation and handles interruptions; it has no tool that passes a fact and its transcript of her speech is never used for grading. Her answer audio is captured in the browser, sent to our server, and graded there by two recognisers and a deterministic parser. The server then tells the model what to say next.

## Shape

One Next.js app, one container, port 3000. The server stays stateless: session state travels as an HMAC-signed token. Audio between the browser and the model goes over WebRTC directly, so the server holds no long-lived connection and the same code runs in Docker and on serverless hosting.

```
            ┌──────────── WebRTC audio + events ────────────┐
 browser ───┤                                               ├─── gpt-realtime-2.1
   │        └───────────────────────────────────────────────┘
   │ 1. POST /api/session        → signed token, first lines
   │    POST /api/realtime       → SDP answer (the server calls /v1/realtime/calls; no credential reaches the browser)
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
   │ 5. model's output transcript → figures checked against the loan (core/guard)
   │        mismatch → cancel response, play pre-rendered line
```

Realtime session settings: `turn_detection: semantic_vad` with `create_response: false` and interruption on, so the model never answers her on its own; a response is created only after the server's lines arrive. The server forwards the browser's SDP offer to `/v1/realtime/calls` with its own key.

## Directive

What `/api/turn` returns for the voice to say: `prompts` (each line with `freedom: "verbatim" | "rephrase"`) and `mode` (`"open"` or `"hold"`). Fixed lines, read-backs and the say-again line are verbatim; only re-explanations may be rephrased. The model is told nothing about the loan beyond these lines, and its standing rules (`src/core/voice-rules.ts`) are repeated with every turn because per-response instructions replace the session's.

A tampered browser can make the model say anything, but it cannot pass a fact: state moves only in `/api/turn`, under a signed token (R-GUARD-1, R-REL-2). A sample or typed answer marks the session as a demonstration for good (R-REL-4).

## Guard

- **Input (R-GUARD-2..4).** Each reading is graded deterministically on its own. `agree` compares the outcomes (figure matched, weekday, contradictions), not the wording, so an incidental number is not a disagreement. Agree: the primary reading's grade stands. Disagree: neither passes nor fails; she is asked to say it again and no figure is named, so the question cannot leak the answer. One reading only: any figure it would keep is read back first. Recognisers get no key terms, because biasing them toward the expected figure makes them "hear" it.
- **Output (R-GUARD-5, R-GUARD-6).** `speechFault` checks the model's transcript against the turn's lines: no figure it was not given, none dropped, no other weekday, and for verbatim lines enough of the words and not much more. A fault cancels the response and plays the committed recording. It runs when the transcript completes, so a fault can be partly heard before it is cut.
- **Second voice (R-FAIL-4, R-FAIL-8).** Prompt-word heuristics on either reading (diarization is finale work). A hit voids the attempt and returns `mode: "hold"`; the browser then turns off the model's turn detection and mutes the mic track except while the key is held.

## Layers

| Path | Role | Rules |
|---|---|---|
| `src/core/` | Number parser, guard, grader, session reducer, ledger, script lines, seed loan | Pure TypeScript. No network, no `process.env`, no clock reads in reducers. |
| `src/providers/` | Sarvam ASR, OpenAI ASR, diarization, meaning check, realtime credential | One interface each in `providers/types.ts`. Missing key → reported as unavailable, never a throw at startup. |
| `src/app/api/` | `session`, `realtime`, `turn`, `samples`, `release`, `tts`, `health` | Thin: verify, call providers, call `step`, sign, respond. |
| `src/agent/` | Browser side: WebRTC connection, mic ring buffer and clip cutting, line relay, output guard, hold-to-talk mode, and the recorded conversations used when no realtime key is set (R-RUN-2) | Client only. Never imports a provider. |
| `src/components/` | Officer setup, conversation screen, result | Borrower screen shows one picture and figure per fact and who is speaking; no text she must read. |
| `evals/` | Golden sets and runner | Each case cites a requirement ID. |

Kept from v1 because it is pure, tested and unaffected by how audio arrives: the number parser and lexicon, grader, ledger, script lines, seed loan, provider adapters and eval cases. New in v2: the guard, the clarifying turn in the session reducer, the realtime route, everything in `src/agent/`, and the conversation screen. The v1 hold-to-talk screen and browser speech recognition are removed.

## Provider table

| Job | Keyed | Without key |
|---|---|---|
| Conversation | OpenAI `gpt-realtime-2.1` over WebRTC | Recorded conversations |
| Recogniser A | Sarvam `saaras:v4`, codemix, `hi-IN` | Cached output for recorded clips |
| Recogniser B | OpenAI `gpt-transcribe` | Cached output for recorded clips |
| Meaning check | OpenAI JSON-schema output | Rule-based check |
| Second voice | Transcript heuristic | Transcript heuristic |
| Fixed lines | Pre-rendered Sarvam `bulbul` audio, committed | Same files |

No provider supports Bhojpuri natively. Both recognisers transcribe it as Hindi codemix, so the parser accepts Bhojpuri numerals as a Hindi recogniser would spell them. The realtime model is told her dialect and given the fixed lines to speak as written; the output guard catches drift in figures, not in wording.

## Checked and open

Checked against the real model: the WebRTC exchange, `create_response: false` with interruption on, switching turn detection off and on, and verbatim Hindi and Bhojpuri lines with figures.

Still open, and only a phone in a room can settle them:

1. Clip cutting: the mic buffer is cut by when `speech_started` / `speech_stopped` arrive, with pre-roll. A late event can clip her first syllable.
2. Latency: two recognisers plus grading before Samjha may speak. `/api/turn` reports `checkMs`.
3. Echo: the phone speaker into the open microphone.

If 1 or 3 fails, the fallback is browser-side silence detection for clip boundaries, or the hold-to-talk mode that already exists.

## Environment

All optional. `OPENAI_API_KEY`, `SARVAM_API_KEY`, `OPENAI_REALTIME_MODEL`, `SESSION_SECRET`.

## Decisions

`docs/adr/0002` is superseded by `docs/adr/0005-guarded-realtime.md`.
