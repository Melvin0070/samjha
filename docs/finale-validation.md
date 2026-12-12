# Finale validation and rehearsal

This is an acceptance matrix, not a score awarded by judges. All inputs below are illustrative. Record the commit, device, language, keyless/synthetic/live mode, expected behavior, observed behavior and why any item was skipped. Never put real audio, loan files, phone numbers or credentials in CI or in the report.

## Round 1: mentors use it themselves

| Weight supplied by the organizers | What to hand the mentor | Failure probe and evidence |
|---|---|---|
| Build depth · 50% | Start an illustrative signing check, refuse the insurance, see the locked result, revise as branch, recheck changed terms, inspect sealed history. Show the same judge behind a phone session. | Wrong arithmetic, negative amount, wrong weekday, weekly amount spoken as monthly, prompted consent and bare yes cannot pass. Recheck after revision must use the revised figure, not a cached original clip. Review and changed are real outcomes, not UI flags. Show commit-linked tests, counts, sample record and absence of payout integration. |
| Live reliability · 20% | Invite off-script answers. Keep one-tap recovery. | Say “one second”, switch English/Hindi, pause mid-number, correct yourself, interrupt, speak softly, cough, allow echo, deny microphone, disconnect/reconnect. Simulate low bandwidth, one/two unavailable providers, stale playback acknowledgements, duplicates and late replies. Record no false advancement and no progress loss; investigate any failed valid turn by language. Don't present fixture transcripts as live ASR. |
| Voice-first flow · 15% | Let the mentor say the terms, ask a question, refuse, and ask for a person without typing. If carrier verified, dial a declared test number. | A keypad can repeat/request a person but never pass a term. Check prompt playback after interruption. If carrier is not field-tested, label the phone path simulated; if voice is unavailable, say why and use the recorded option openly. |
| User fit for voice · 15% | Introduce one borrower at a noisy Bihar group meeting, with a headset and a helper on request. | Avoid requiring on-screen reading, explaining affordability, coercing camera use, or replaying confidential answers on speaker. Use native-speaker rehearsal and a refusal story, not agreement by the presenter alone. Note all device and language limitations. |

## Round 2: jury

| Weight supplied by the organizers | Claim to evidence, not to rhetoric |
|---|---|
| Problem / market · 25% | NCAER/MFIN comprehension gap and RBI KFS acknowledgement are sourced; propose branch-based discovery and a lender-owned pilot. Show why terms and add-on choice are separate. Don't infer adoption, revenue or clinical/financial outcomes from a survey. |
| Edge / adoption · 25% | Compare field reading/paper, existing servicing IVRs and managed AI call platforms. Fairly acknowledge deterministic tools in competitors. Differentiate one decision engine across channels, a refusal that changes terms, and auditable handoffs. Show implementation and cost formula, say what has not been validated. |
| Technical relevance · 25% | Walk through independent final transcripts, deterministic facts, versioned transition, atomic state, output guard, and a sealed synthetic record. Show provider-off behavior; separate advisory identity from approval. Explain exactly what the seal covers. |
| Risks / challenges · 25% | Demonstrate coaching and uncertainty routing, withdrawal/no camera, no payments/OTP, no real payout, evidence privacy, human queue, no number exposure, failed storage. Disclose speech disparity, region, field and legal gates, budget and actual outage behavior. |

## Test evidence and release gate

- **Fast checks:** `npm run check`; `npm run lane`; `node scripts/e2e.mjs http://127.0.0.1:3000` against a local app. Run suites plus traces on the same commit that is to be shown. Generated audio scorecard reflects synthetic inputs unless labelled otherwise.
- **Paired audio evidence:** Use held-out, permitted utterances for each term, language, code-mix, short number, correction and refusal; quiet/headset, room noise, echo, narrowband calls and backgrounding. Measure per-slice false pass, false fail, clarification rate, completion, p50/p95 response start and interruption-to-audio-stop. Product goals (not results): zero known unsafe passes on regression gates and barge-in target from the phone requirement. Do not infer a zero field-error rate from a finite set.
- **Fault evidence:** Delay/reorder grading and playback callbacks, retry exact same command, retry stale command with changed input, reject a second release, replace and reconnect transport, drop either provider, fail both providers/store, deny microphone/camera. Assert no subsequent grade after a terminal state. Run local WebSocket fixtures and a separate carrier run, not just fake adapter tests. Run Docker without mounted credentials. Do not use any attack automation against hosted infrastructure; defensive invariants are tested inside the application and its mocks.
- **Stage cut:** Rehearse in Android Chrome/headset and on the ordinary carrier test phone. Time the actual stage sequence from [finale.md](../specs/finale.md). “Done” requires a passed artifact for each claimed capability. Leave out failed or untested items whole. Keep recorded fallback visible and distinguish a synthetic simulation from a scheduled human follow-up.
- **Go-live cut:** No production claim is authorized by hackathon readiness. Legal, carrier, identity, loan-system integration, India-residency, institutional permissions, native-speaker data, monitoring/SLO and incident gates must independently pass.
