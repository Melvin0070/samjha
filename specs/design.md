# Samjha design

## Shape

One Next.js app, one container, port 3000. UI and `/api/*` routes share a process. The server is stateless: the whole session travels as an HMAC-signed token, so the same code runs in Docker and on serverless hosting, and the client cannot forge progress (R-REL-2).

```
browser ── hold-to-talk audio / text / sample id ──▶ POST /api/turn
                                                      │ verify token
                                                      │ ASR            (providers/asr)
                                                      │ coaching check (providers/coaching)
                                                      │ deterministic grade (core/grader)
                                                      │ meaning grade  (providers/meaning)
                                                      │ step(state, event) (core/session)
                                                      │ resolve SayItems → Prompts
browser ◀── new token, view, prompts ─────────────────┘
```

## Layers

| Path | Role | Rules |
|---|---|---|
| `src/core/` | Number parser, grader, session reducer, ledger, script lines, seed loan | Pure TypeScript. No network, no `process.env`, no Date.now() inside reducers (timestamps come in on events). |
| `src/providers/` | ASR, TTS, meaning (LLM), coaching adapters and the registry that picks one from env | Each adapter implements an interface from `providers/types.ts`. Missing key → keyless fallback, never a throw at startup. |
| `src/app/api/` | Route handlers | Thin: parse, call providers, call `step`, sign, respond. Types from `src/lib/api-types.ts`. |
| `src/lib/` | Token signing, API types, client helpers | |
| `src/app/`, `src/components/` | Screens | Officer setup → borrower session → result. |
| `evals/` | Golden datasets and the runner | Each case cites a requirement ID. |

Contracts live in `src/core/types.ts`, `src/providers/types.ts` and `src/lib/api-types.ts`.

## Interface

Three screens in `src/components/`: `SetupScreen` (officer), `SessionScreen` (borrower, with `OfficerPanel` as a bottom sheet on a phone and a fixed side column from 900 px), `ResultScreen` (officer). The borrower screen fits one viewport with no scrolling: progress, one picture and figure per fact, what Samjha is saying, and one hold-to-talk key in the thumb zone. Whose turn it is shows in the key's icon and colour, never in text (R-VOICE-1). The officer panel keeps sample answers and the typed fallback folded behind an "answer without voice" toggle, open by default only when no microphone path exists (R-RUN-2).

The visual language is NeoPOP-style, hand-built in `src/app/globals.css` on Tailwind 4 with no component library: a near-black ground, flat colour panels with a blueprint grid, hairline tiles, elevated keys that press down, and isometric pictures in `public/art/` (rendered once by `npm run art:render`, committed so the app shows them without a key). No blur, so it stays cheap on a low-end phone. Type is Outfit for Latin text, Fraunces for display headings, and Anek Devanagari for all Devanagari.

## Core modules

- `numbers.ts` — `parseNumbers(text): number[]`. Handles Devanagari and Latin script, Hindi/Bhojpuri/Maithili words, English words, digits in either script, multipliers (sau, hazaar, lakh), fractions (saadhe, dedh, dhai, sawa, paune), and spoken shorthand ("eight seventy" → 870).
- `grader.ts` — `gradeDeterministic(factId, transcript, loan)` and `combine(det, meaning, progress)` → `GradeResult`. Also `rulesMeaning(...)`, the keyless meaning check.
- `session.ts` — `createSession(loan, lang, id, ts)` and `step(state, event)` → `StepResult`. All failure handling (R-FAIL-*) lives here.
- `ledger.ts` — `appendTurn`, `verifyLedger`. SHA-256 over the canonical JSON of the turn plus `prevHash`.
- `script.ts` — every fixed line per language, keyed by line ID; `factQuestion`, `factExplain`, canned re-explanations, and bundled sample answers.

## Provider chains

| Layer | Keyed | Keyless |
|---|---|---|
| ASR | Sarvam `saaras:v4` codemix (`hi-IN` for Hindi and Bhojpuri, `mai-IN` for Maithili), then OpenAI | Browser SpeechRecognition (client sends `text`), sample answers, typed fallback |
| TTS | Sarvam `bulbul:v4-flash` `hi-IN` | `public/audio/{lang}/{lineId}.mp3` pre-rendered, then browser speechSynthesis |
| Meaning | OpenAI JSON-schema output, then Sarvam `sarvam-105b` | `rulesMeaning` and canned re-explanations |
| Coaching | Sarvam batch diarization (after the answer) | Transcript heuristic |

No provider supports Bhojpuri natively. Bhojpuri speech is transcribed as Hindi codemix, so the deterministic parser must accept Bhojpuri and Maithili numerals as a Hindi recogniser would spell them, and the LLM is told the speaker's dialect.

## Token

`base64url(JSON(SessionState)) + "." + base64url(HMAC-SHA256(secret, payload))`. Secret from `SESSION_SECRET`; when unset, a built-in development secret is used and `/api/health` says so. Release checks: signature valid, ledger verifies, status `passed`, six facts passed.

## Replay and sealing

Signing alone cannot stop an old token being replayed to roll back failures. `src/app/api/_lib/session-store.ts` keeps the latest ledger head per session id in process memory: `/api/turn` and `/api/release` refuse a token whose head is not the latest (409), and release is single-use. When the id is unknown (restart, another instance) the token is accepted and release says `replayCheck: "unavailable"`. `view.ledgerSeal` is an HMAC of the ledger head under the server secret, so a ledger that was edited and re-chained fails `verifySeal`.

`DeterministicGrade` carries three optional fields added after red-teaming: `contradictions` (negated concepts), `rejected` (why the answer cannot count: several candidates, wrong unit, figure dump) and `echo` (she repeated Samjha's line). `combine` fails on the first two whatever the meaning check says; `step` re-asks without counting on the third.

## Environment

All optional. See `.env.example`.

`SARVAM_API_KEY`, `OPENAI_API_KEY`, `OPENAI_MODEL`, `SESSION_SECRET`, `MOCK` (force keyless).

## Decisions

Recorded in `docs/adr/`.
