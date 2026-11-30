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
| `src/app/api/` | `session`, `realtime`, `turn`, `ask`, `samples`, `release`, `tts`, `health` | Thin: verify, call providers, call `step`, sign, respond. |
| `src/agent/` | Browser side: WebRTC connection, mic ring buffer and clip cutting, line relay, output guard, hold-to-talk mode, and the recorded conversations used when no realtime key is set (R-RUN-2) | Client only. Never imports a provider. |
| `src/components/` | Officer setup, conversation screen, result | Borrower screen shows one picture and figure per fact and who is speaking; no text she must read. |
| `evals/` | Golden sets and runner | Each case cites a requirement ID. |

Kept from v1 because it is pure, tested and unaffected by how audio arrives: the number parser and lexicon, grader, ledger, script lines, seed loan, provider adapters and eval cases. New in v2: the guard, the clarifying turn in the session reducer, the realtime route, everything in `src/agent/`, and the conversation screen. The v1 hold-to-talk screen and browser speech recognition are removed.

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
2. Latency: `/api/turn` reports `checkMs` and `timings` (`hearMs`, `gradeMs`, `linesMs`). Measured with the committed Hindi sample clips against the real services: about 3 s for a pass (recognisers about 1 s, meaning check about 2 s) and about 4 s for a fail, where the re-explanation is the long pole. That is still slow for a conversation; streaming recognition is the next step.
3. Echo: the phone speaker into the open microphone.

If 1 or 3 fails, the fallback is browser-side silence detection for clip boundaries, or the hold-to-talk mode that already exists.

## Environment

All optional. `OPENAI_API_KEY`, `SARVAM_API_KEY`, `OPENAI_REALTIME_MODEL`, `SESSION_SECRET`, `SPEECH_GUARD` (`off` disables the server's watch on the call).

## Planned components

None of this is built. It records where each planned requirement (`P-` IDs in `specs/requirements.md`) attaches to today's code, so the full product can be built without moving the parts that already work. `docs/product.md` describes the product. The type sketches below are proposals: they enter `src/core/types.ts` only together with this file, as the contract rule requires.

### What changes underneath: state

Today the server holds no state. The session travels in a signed token, and the loan is code (`LOANS`). Lender products, borrower profiles, payout accounts, helpline cases and the compliance view all need a store. That is the largest change, and it gets its own ADR when it is built. Grading and release stay as they are: pure functions over a token and a ledger. The store holds products and finished records. It never holds a check that is still running.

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

- `FactId` is a closed union of six. A product needs open step IDs: the reducer's `FACT_ORDER` becomes a per-session script order, built from the product and carried in the token. The six stay first and fixed (P-LOAD-2).
- Drafting is offline and approved by compliance. A model drafts `Clause` lines from the lender's documents, and a person approves them. Approved lines are pre-rendered by TTS like today's fixed lines, so `script-text.ts` becomes per-product data.
- Grading reuses the grader. A clause with figures goes through `numbers` and the deterministic check. One without goes through concepts and the meaning check, as the insurance fact does today.
- The record names `productId@version` (P-LOAD-5).
- The borrower profile (P-PICK-1) is a stored row: her name, her language, and the IDs of her active loans. The session token carries only her ID and language, as it carries the loan today.

### Add-on consent (P-CONSENT-*)

- **New steps.** Each add-on gets two steps in the script order: `addon_explain:<id>`, graded like insurance, then `addon_consent:<id>`.
- **Consent verdict.** It is `chosen | not_chosen | unclear`. A deterministic pass runs first: a negation beside the add-on ("नहीं चुना", "ज़बरदस्ती", "पता नहीं था") is `not_chosen`, and no model can override it, as with `contradictions` today. A bare yes is `unclear` (R-GRADE-7). The meaning check then decides between `chosen` and `unclear` for a free answer.
- **Not chosen stops the add-on, not the check.** `not_chosen` does not fail the session. It marks the add-on, and release refuses while any add-on is `not_chosen`, until a signed branch entry says it was removed (P-CONSENT-3). This extends R-REL-2's checks in `/api/release`.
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
- **Adapters.** `faceMatch` runs on AWS Rekognition `CompareFaces` in the Mumbai region. `lipSync` runs on a self-hosted audio-visual sync model, such as SyncNet. `speakerIs` runs on a self-hosted speaker-embedding model, such as SpeechBrain ECAPA-TDNN; Azure and Amazon have withdrawn their hosted voice-ID services. Costs and sources are in `docs/pitch-sources.md`.

### Payout and check-back (P-PAY-*)

- **Payout lock.** The payout account is verified by the lender's own system before the session starts and is bound into the signed token at `/api/session`. The release response names it. No later request can change it (P-PAY-1).
- **Check-back.** The 30-day check-back is run by the lender's non-sales team. Samjha supplies the call list and the questions, and appends the result as a signed entry to the same record (P-PAY-2). The same voice stack can make that call over SIP.

### Helpline (P-HELP-*)

- **Phone line.** A SIP carrier connects the call to the realtime model. The guard design is unchanged: the model speaks only lines the server gives it, and the server watch (R-GUARD-8) already runs on its own connection to the call. Her caller number finds her loans in the store, and if she has several, the loan is confirmed by voice.
- **Answers** are `askRecord` today (R-ASK-*).
- **Actions.** Each action is a case with an intent:

  ```ts
  type HelplineIntent = "complaint" | "harassment" | "agent_check" | "insurance_claim" | "repayment_difficulty" | "callback";
  interface HelplineCase { ref: string; intent: HelplineIntent; loanId: string; openedAt: string;
    dueBy: string; status: "open" | "decided"; decidedBy?: string }
  ```

  An intent is found first by keywords, as Ask does today, then by the meaning check. It is filed only after Samjha reads back what it will file and she confirms. Each case is a signed, hash-chained entry (P-HELP-8). It reaches the lender's grievance desk through an adapter (webhook or email). `dueBy` is 30 days from filing (P-HELP-3).
- **Never asks, never collects (P-HELP-9).** This is enforced in the output guard, not left to the prompt. `speechFault` gains a list of forbidden asks (OTP, PIN, paise bhejo, payment links), so any line containing one is cut the way a stray figure is. The helpline has no outbound-call path for repayment.

### Compliance view (P-COMP-*)

This is a read-only page over the stored records. Every count links to records that verify on their own with `verifyLedger` (P-COMP-2).

### Order and ADRs

The order of work is in `specs/tasks.md`. `docs/adr/0007-people-decide.md` records the rule all of the above follows: checks route to people, and nothing automated blocks her or chases her.

## Decisions

`docs/adr/0002` is superseded by `docs/adr/0005-guarded-realtime.md`. `docs/adr/0006-server-watch-on-the-call.md` adds the server's watch on the call. `docs/adr/0007-people-decide.md` sets the rule for the planned consent, identity and helpline work.
