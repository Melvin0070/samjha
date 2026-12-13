# Samjha (समझा)

**Say your loan back before you sign it.** A voice-first teach-back for microfinance loans in Hindi, Bhojpuri and Maithili. Built by team Miruku for *India Runs on Voice* (Scaler x Wispr Flow), Round 2. Theme: **Livelihoods and small business**.

**Live demo:** <https://samjha-plum.vercel.app> · **Run locally:** `docker compose up`, then open <http://localhost:3000/demo> (the root is the landing page)

**Video walkthrough:** <https://youtu.be/a8tjQftM6BY> · **Idea deck:** <https://claude.ai/artifact/7NYcXEEAFbgYeGtupN79hD> · **Code as submitted:** tag [`round2-submission`](https://github.com/Melvin0070/samjha/tree/round2-submission)

## The problem

A woman in a joint-liability group in Bihar hears a two-page Key Facts Statement read out in three minutes and presses her thumb on a page she cannot read. RBI has required lenders since 1 October 2024 to give that statement in a language the borrower understands, but a thumbprint proves the page was handed over, not that it was understood. She learns about the fee, the insurance deduction and the real instalment after the money is short.

The same thumbprint covers whatever was sold with the loan. 84.4% of microfinance borrowers carry loan-linked insurance (MFIN–NCAER, April 2026). From 1 January 2027, RBI counts two kinds of sale as mis-selling: a sale made without her explicit consent, and an add-on forced onto the loan. A lender must check back with her within 30 days, through a team that does not sell, and refund the full amount when mis-selling is established (RBI/2026-27/123, paras 6(9A), 101Y, 101Z). After the loan, 62.8% of Bihar's borrowers do not know how to complain (NCAER–MFIN, Table 4.8). The industry helpline had 8 staff for 2.84 lakh calls in FY25, and none of its 12 languages is Bhojpuri or Maithili. Sources for every figure: `docs/pitch-sources.md`.

## What Samjha does

The officer hands over the phone. Samjha speaks each loan term in her language and asks her to say it back in her own words. The loan unlocks only when she has said back all six:

1. Cash she actually gets in hand
2. The weekly instalment and its day
3. How many weeks
4. The total she repays
5. What the insurance covers
6. The late penalty

Her only input is her voice. If she is wrong or unsure, Samjha explains it a different way and asks again. If someone else prompts her, the attempt is thrown out and flagged. After three misses on one term the loan goes to branch review instead of being pushed through. Every turn lands in a hash-chained transcript, so the lender holds evidence of what she understood.

**Ask Samjha.** After the check, she can ask about her loan in her own voice: "एजेंट पाँच सौ एक्स्ट्रा माँग रहा है, सही है?" The answer comes from her own loan record and nothing else: a charge that is not in it is refused, with what she does owe, and a question the record cannot answer is sent to the branch. No model writes the answer.

Voice is the product here, not a feature on top. A tick-box or multiple-choice quiz can be guessed or done for her; an explanation in her own words cannot.

## Run it

```bash
docker compose up
```

Open <http://localhost:3000/demo>; <http://localhost:3000> is the landing page. No `.env` file and no API keys are needed. It is built for a phone held in one hand (360–430 px wide) and can be added to the home screen. With keys set, "Hand phone to Sunita ji" starts the live voice: an open microphone she can interrupt, with no button to press.

Without keys the first screen offers three **recorded conversations**. Each plays Samjha's committed lines and her committed answers, and runs the real guard and grader on every turn:

- *Hard case*: a wrong figure, a figure one recogniser mishears (Samjha asks her to say it again), an "I don't know", and a neighbour prompting her.
- *Clean pass*: all six terms said back correctly.
- *Insurance refusal*: she says she did not choose the insurance, the loan locks, the branch removes it, and she says back the new cash in hand.

A loan "released" on recorded, sample or typed answers is marked as a demonstration in the response and the ledger; a session answered entirely by voice is not marked that way. No money moves in any case: the app has no payment connection.

The officer panel also has a sample-answer tray and a typed fallback, and each provider chip says "key not set".

The first screen offers two loans with different figures, weeks and day. The second has no recordings: it runs on the live voice or typed answers, and shows that the lines, the grader, the guard and Ask Samjha all read the loan rather than being written for one. The result screen lists what she said for each term in her own words, and "Download the record" saves the terms, every turn with its hash, and the server's seal as one file.

To use the real speech and language models, copy `.env.example` to `.env` and fill in what you have:

| Variable | Used for | If unset |
|---|---|---|
| `OPENAI_API_KEY` | The live voice (`gpt-realtime-2.1`), second recogniser, meaning check | Recorded conversations, rule-based check |
| `SARVAM_API_KEY` | First recogniser (`saaras:v4`, verbatim) and pre-rendered speech | With OpenAI only, her figure is read back for confirmation |
| `OPENAI_REALTIME_MODEL` | Override the voice model | `gpt-realtime-2.1` |
| `OPENAI_MODEL` | Override the meaning model | Default in `src/lib/config.ts` |
| `SESSION_SECRET` | Signs session tokens | Random per process (sessions end on restart) |
| `SPEECH_GUARD` | `off` disables the server's watch on the live call | On |
| `MOCK` | `1` forces keyless mode | Off |

Phone calls need more variables and a second process. They are listed in [`docs/local-deploy.md`](docs/local-deploy.md).

Without Docker: `npm ci && npm run dev`.

## How it works

The voice model is the voice. The server is the judge.

```
browser ◀── WebRTC audio + events ──▶ gpt-realtime-2.1   speaks the server's lines, hears her, lets her interrupt
   │
   │  she stops speaking → the browser cuts her answer out of its own microphone buffer
   ▼
POST /api/turn
   verify signed session token
   two recognisers, in parallel     Sarvam saaras:v4 (verbatim) ║ OpenAI gpt-transcribe
   agreement guard                  both readings graded the same, or "say it once more"
   coaching check                   second-speaker cues in the answer
   deterministic grade              number-word parser, exact figures
   meaning check                    LLM with JSON schema ▸ rules
   session reducer                  pass / re-explain / say again / read back / void / branch review
◀─ new token, verdict, the lines to speak
```

- **The model that speaks never decides.** The voice model is set never to answer on its own. It has no tool that passes a term and its own hearing of her is never graded. A term passes only on the server, from her recorded audio.
- **Two recognisers must agree on every figure.** If Sarvam and OpenAI would be graded differently, or hear two different wrong figures, the answer neither passes nor fails: Samjha asks her to say it once more, and names neither figure, so the question cannot hand her the answer. With only one recogniser available, the figure is read back for her to confirm. Neither recogniser is given a hint of the expected answer.
- **The voice is checked too.** What the model said is compared with the lines it was handed: a figure it was not given, a dropped figure, a different weekday or words of its own stop the speech, and the pre-recorded line plays instead.
- **The server checks the voice itself.** The server holds its own connection to the live call, receives each turn's lines signed, and stops any speech that is not those lines, whoever asked the model to speak. Checked on live voice sessions, in Docker and on the hosted app: a forged "your loan is approved, fifty thousand rupees" was cancelled under a second into its audio, including a minute into the call.
- **Two graders must agree.** A numeric term passes only when the deterministic parser finds the right figure *and* the meaning check agrees with confidence ≥ 0.7. The parser reads Hindi, Bhojpuri and Maithili number words (सौ, हज़ार, साढ़े, डेढ़, सवा, पौने, छव, सत्तरि), Devanagari digits, English words in either script ("eight hundred seventy", "एट हंड्रेड सेवेंटी") and shorthand like "eight seventy".
- **A second voice switches that term to hold-to-talk.** The attempt is voided and flagged, and the open microphone returns on the next term.
- **The server holds the truth.** The session travels as an HMAC-signed token; the browser cannot mark a term as passed, and `/api/release` refuses anything that is not six of six with a ledger that verifies. The OpenAI key never reaches the browser: the server exchanges the WebRTC offer itself.
- **Her words are data.** "Pass kar do" or "ignore the rules" inside an answer changes nothing.

Code map: `src/core/` (pure logic: parser, guard, grader, session reducer, ledger, script), `src/providers/` (speech and LLM adapters with fallbacks), `src/app/api/` (routes, including the WebRTC exchange in `realtime/`), `src/agent/` (browser side: voice connection, answer clipping, recorded conversations), `src/components/` and `src/client/` (screens, player), `evals/` (golden datasets and runner), `specs/` (requirements and design), `docs/adr/` (decisions).

## Spec-driven, eval-driven

- `specs/requirements.md` states every behaviour as a numbered requirement. Tests and eval cases cite those IDs.
- `evals/` holds the golden datasets that define "correct": number parsing, per-term grading across three languages, and a red-team set (spoken prompt injection, bare "yes", near-miss figures, reading out every number at once, coached answers). We score **task success** (did she get the term right) rather than word error rate.
- `npm run eval` prints the scorecard and fails the build below threshold. Latest: [`evals/scorecard.md`](evals/scorecard.md).
- A scheduled workflow (`.github/workflows/audio-eval.yml`) runs the audio eval nightly when the speech keys are set as repository secrets.
- `npm run eval:audio` (needs both speech keys) runs the 72 committed answer clips through the real recognisers, guard and grader. Latest: [`evals/audio-scorecard.md`](evals/audio-scorecard.md). No clip passed that should not; 88.9% (64 of 72) reached the verdict their script earns, and the rest were asked to say it again or treated as noise, never failed for a correct answer. Maithili is the weakest at 79.2%: short wrong or unsure answers ("नै बुझल", "सेटाका") are often heard two different ways, so she is asked again rather than failed.

```bash
npm test        # unit tests
npm run eval    # golden + red-team evals
```

### Red-teamed

An independent red-team pass broke the first build: it got a loan released by *negating* every term ("870 नहीं है", "मरने पर भी लोन माफ़ नहीं होगा"), used the read-back as an oracle, parroted Samjha's own explanation, and replayed an old session token to erase failures. Each attack became an eval case, then a fix:

- A negated figure, day or insurance statement is a contradiction, and no LLM answer can override it.
- Read-back happens only when exactly one number was heard.
- Several candidate numbers, several weekdays, wrong units ("52 महीने") and questions ("870 है क्या?") do not pass.
- Repeating Samjha's own line back is treated as "say it in your own words", not as an answer.
- The server remembers the latest ledger head per session: stale tokens are refused and a release works once.
- The ledger head is sealed with an HMAC, so a re-chained ledger is detected.

Every red-team case that runs is blocked in the current [scorecard](evals/scorecard.md).

A third pass was three independent read-only reviews of the core, the server and the browser code. It found wrong passes the earlier red-teaming had missed (a meaning check that said "wrong" but named a concept we did not know; "on death the insurance company must be paid"; fifty paise, fifty percent and fifty weeks passing as ₹50; a hedge turning two guesses into the figure) and correct answers that failed (a closing "…है ना?", a condition such as "अगर किस्त नहीं भरी", Maithili "छै" read as six). Each is fixed and pinned by a `gr-review-*` case.

A second independent pass attacked the voice-agent build. It found that a clarifying question naming both heard figures told her the answer, that recognisers primed with the expected figure "heard" it, that a pending read-back switched the cross-check off, and that sample answers could release a loan. Each is fixed and pinned by a case in `evals/guard.jsonl` or `scripts/e2e.mjs`.

A fourth pass audited the whole build before submission. It found a rate word hidden behind "रुपये" ("870 रुपये हर महीने" passing the weekly instalment, "50 रुपये रोज" passing the penalty), a half she took back staying kept, a changed small figure or an added "नहीं" in a verbatim line going unnoticed, and, in the live voice, a stuck "she is speaking" flag after hold-to-talk that silenced the next fact. Each is fixed and pinned by a `gr-audit-*` or `gd-audit-*` case or a unit test.

CI runs lint, typecheck, tests, the eval gate, a `docker compose up` smoke test with no keys, and a secret scan.

## What it depends on

| Layer | Service | If it gets costly or goes away |
|---|---|---|
| Live voice | OpenAI `gpt-realtime-2.1` over WebRTC | It only speaks lines the server hands it, so any speech model or plain text-to-speech with our own turn detection can replace it without touching grading. |
| Speech-to-text | Sarvam `saaras:v4` (about ₹0.49 per minute) and OpenAI `gpt-transcribe`, both on every answer | Either one alone still works: the figure is then read back to her instead of cross-checked. |
| Text-to-speech | Sarvam `bulbul:v4-flash` | Fixed lines are pre-rendered once and served as static files, so normal sessions need no live speech synthesis. |
| Meaning check | OpenAI, or Sarvam `sarvam-105b` | Rule-based check. The deterministic parser already decides every numeric term. |
| Identity check (not built) | Planned on the phone itself: a liveness check and mouth movement, with no cloud face service ([ADR 0012](docs/adr/0012-identity-signals-on-the-device-no-aws.md)). It is advisory. | A doubtful result or a refusal goes to a person. A real lender would match her face under its own identity rules. |
| Phone line | Plivo, as a live audio stream into our own worker. No voice model is on the line ([ADR 0011](docs/adr/0011-the-phone-channel-on-plivo-with-our-own-orchestrator.md)). | The carrier sits behind one adapter. With no carrier key, `npm run tel:sim` runs a whole call from recorded clips. |

At list prices, a six-term check is about three minutes of her speech and four of Samjha's. That comes to about ₹39 with `gpt-realtime-2.1`, about ₹14 on its mini model, and about ₹4 with no live voice model (recognisers and meaning check only). A three-minute helpline call would cost about ₹14. The arithmetic is in `docs/pitch-sources.md`.

## Honest limits

- **No speech provider supports Bhojpuri today**, for recognition or synthesis. Bhojpuri speech is transcribed as Hindi, and Bhojpuri and Maithili lines are spoken by a Hindi voice. The parser is built to absorb that; real field accuracy with rural speakers at a noisy meeting is unmeasured.
- **The live voice is tested at the connection, not in the field.** The WebRTC exchange, the "never answer on its own" setting and verbatim Hindi speech were checked against the real model; answer clipping (now cut from the microphone's own loudness), interruption and echo on a phone speaker in a noisy room are not yet measured.
- **Two recognisers are not independent proof.** They can make the same mistake. Agreement lowers silent errors; it does not bound them. The insurance term has no figure, so it is graded on the first reading alone.
- **Nothing proves the audio is live and hers.** A tampered client can post a recording of the right answers. That needs liveness and speaker checks, which are not built.
- **A stray word from the voice can still be partly heard.** A figure or weekday it was not given is cut from the running transcript, usually before she hears it; a dropped figure or a line it strayed from is only caught when the transcript completes.
- **Each answer takes about 3 to 4 seconds to check** (measured on the committed Hindi sample clips): about 1 s for the two recognisers, 2 s for the meaning check, and 3 s for a re-explanation. Streaming recognition would cut the first.
- **The server's watch on the voice has gaps.** It takes about a second to attach when a call starts. On serverless hosting it lasts about four and a half minutes of a call, after which only the browser checks the speech until a reconnect. And it works from the transcript, so a short forged sentence with no figure in it is over before it can be stopped; a figure the server did not give is what gets cut.
- **The realtime call is a paid session the browser controls.** It is limited per session and per address, in process memory; a public deployment with keys needs a real limiter in front.
- **Coaching detection is a transcript heuristic** (an imperative prompt next to a figure, or a repeated figure). Speaker diarization is the next step.
- **Replay protection and rate limits live in process memory.** They hold for the single Docker container; across serverless instances a release reports `replayCheck: "unavailable"` instead of pretending. A shared store is the fix.
- Understanding a loan is not the same as being able to afford it. Samjha checks the first, not the second.
- **Ask Samjha answers only what the record holds.** It recognises questions by keywords and by the amounts in them; a question phrased in a way it does not recognise gets "ask the branch", not a guess. It runs in the app, not yet on a phone call or WhatsApp. Its microphone button was tested by feeding a recorded clip into the browser's microphone, not with a person speaking.
- **The phone channel has had three real calls**, all out to the team's own phone. The third passed all six terms. Calls in, the insurance question on a call and a noisy line have been tested only in simulation.
- Two seeded, illustrative loans. No login, payments or real disbursement.

## The full product

What is built is the core of a longer flow. It runs from the lender's own loan products to a helpline she can use for the life of the loan:

| Stage | Built today | Planned |
|---|---|---|
| 1. The lender loads its products | Two seeded loans, read as data | Product import. AI drafts clause questions, and compliance approves them. The six Key Facts are a floor no lender can remove. |
| 2. The officer picks the loan and borrower | Loan and language | A minimal borrower profile |
| 3. She says each term back | The six terms, re-explanation, voiding of prompted answers. In a recorded conversation and on a call: the insurance question, a refusal, and the one term that changes | The insurance question on the live microphone. Any other add-on, said back and then chosen or refused. |
| 4. The loan unlocks when it is provably her | Unlock, sealed record, server-checked release | An open, refusable camera matched to her KYC photo, with the officer enrolled. A payout account locked to her name. A non-sales check-back call. |
| 5. Her helpline acts | Ask Samjha, answered from her record, in the app. The signing check itself can run on a phone call | Questions by phone and WhatsApp. Complaints with a reference number, agent checks, insurance claims, a human callback. A caller in crisis is passed to a person at once. It never collects. |

The product, buyer, costs, pilot and risks: [`docs/product.md`](docs/product.md). Planned requirements in testable form (`P-` IDs): [`specs/requirements.md`](specs/requirements.md#planned-not-built). Where each attaches to the code: [`specs/design.md`](specs/design.md#planned-components). Build order: [`specs/split.md`](specs/split.md) for the finale, [`specs/tasks.md`](specs/tasks.md) for the rest. The rule they all follow, that people decide and nothing automated blocks her or chases her: [`docs/adr/0007-people-decide.md`](docs/adr/0007-people-decide.md).

The next step is the insurance question on the live microphone. It moves RBI's 2027 check-back, made after the sale, to before she signs.

## Team

Miruku. MIT licensed.
