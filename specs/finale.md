# The finish line for 13 December 2026

What Samjha is when the hackathon day ends. This page decides scope for the finale. `specs/requirements.md` still holds each behaviour, `specs/design.md` how it is built, and `specs/tasks.md` the order of work.

The seven items were decided on 7 December 2026. The same day the team answered the open questions, and those answers are under "Decided". Later that day the team brought five more groups into scope; they are the second wave, items 8 to 12. The team signed off the twelve items, their "done when" lines, the lanes, the calendar and the stage run sheet on 8 December 2026. A change to any of them is made here first. On 12 December 2026 the phone line, the identity services, the lanes and the order of work were re-locked, under "Re-locked on 12 December 2026". Where that section and an older line disagree, that section wins. On 13 December 2026 the remaining work was split between two people, Sabari and Melvin: who does what, in what order and what was dropped is in [split.md](split.md).

[ADR 0013](../docs/adr/0013-production-voice-and-trust-boundaries.md) and the [production workflow](production-workflow.md) now govern implementation: constrained speech, independent phone media runtime, fail-closed durable state, no real payout, and no deprecated speaker-identification model. The story and item numbers below still define finale scope. Claims require the [validation matrix](../docs/finale-validation.md); a simulated phone call is never labelled a carrier run.

## Done, in one paragraph

On an Android phone in Chrome, with a headset, a judge watches one loan from start to finish. The camera is announced and Sunita is shown to be a live person. She says the six terms back. She refuses the insurance, and the loan is released without it. The lender gets a sealed record, and that same check shows up in the compliance view. Her own phone rings for a private check. Later she reports a demand for extra money and gets a complaint number. A gold loan and a bank loan run through the same check, a loan can be loaded from a photo of its sanction letter, a check can run in flight mode, and she can call Samjha's number and hear her loan. While the stage laptop is up, anyone can ring Samjha's Indian number and say the six terms back by voice alone. Every screen in the app is part of that story or is not in the app. The same story runs with no keys and no network. Nothing on screen claims more than is built.

## Decided on 7 December 2026

| Question | Answer |
|---|---|
| What is in scope | All seven items. There are no cut lines. The camera matters most after the refusal story. |
| Second wave | Also in scope: a bank loan, reach by phone, the lender's side, checks with no signal, and the identity cases. Items 8 to 12. |
| The day | Build hours on campus, then the demo. |
| Demo slot | About 5 minutes. |
| Sunita's voice on stage | Live, in Hindi. The recorded conversation is one tap away. |
| Stage device | An Android phone, Chrome, wired headset. |
| The store | Upstash Redis through the Vercel Marketplace, with an in-memory store when no key is set. `docs/adr/0009-a-shared-store-on-upstash-redis.md` |
| Face match | AWS Rekognition, with the team's AWS keys. Replaced on 12 December 2026, below. |
| Liveness | AWS Face Liveness, with AWS's own camera component. The package tree and an identity pool for the browser were approved. Replaced on 12 December 2026, below. |
| One voice, the officer's voice, lip movement | Hosted stand-ins, named for what they are. `docs/adr/0010-identity-signals-from-hosted-services-for-the-finale.md`. Mouth movement moved to the device on 12 December 2026. |
| Camera parts that must be real on stage | Face match, random phrase, liveness, mouth movement, one voice throughout, officer enrolled. Reduced on 12 and 13 December 2026 to the random phrase, liveness and mouth movement (ADRs 0012 and 0013). |
| Phone line | Twilio, with the team's account. Replaced on 12 December 2026, below. |
| Audio for new lines | Rendered in Hindi, Bhojpuri and Maithili. The clip count is stated before each paid run. |
| Gold loan | Repaid in monthly instalments, so the six-fact floor is unchanged. |
| Household total | Asked in the private check, not at signing. |
| How work lands | One pull request for each item. It is merged when the checks and that item's "done when" lines pass. |

## Re-locked on 12 December 2026

| Question | Answer |
|---|---|
| Why | On 12 December no finale item was built, the calendar below had not been met, and the judging criteria had become known. The scope does not change. The order, the phone line, the identity services and the lanes do. |
| What the work is ordered by | Round 1 is judged by mentors who use the app themselves and go off-script: build depth 50% (the logic, data and fallbacks built beyond the APIs), live reliability 20%, voice-first flow 15%, user fit for voice 15%. Round 2, for the top fifteen teams, is a jury: problem and market, edge and moat, technical depth, and risks, a quarter each. |
| Phone line | Plivo, on the team's Indian number, as a live two-way audio stream into our own orchestrator. Not Twilio, and not record and play. `docs/adr/0011-the-phone-channel-on-plivo-with-our-own-orchestrator.md` |
| What a call does first | The six-term check itself, by voice alone, for anyone who rings the number or asks the app to ring them. The private check (item 7) and reach by phone (item 9) are built on that. |
| Face match and liveness | No AWS. Liveness and mouth movement run on the device. The face match is shown as not checked unless a trial passes. `docs/adr/0012-identity-signals-on-the-device-no-aws.md` |
| Hosting | The live app and the phone worker run on one laptop behind tunnels (`docs/adr/0014-finale-runs-on-a-laptop-vercel-is-the-front-door.md`). The worker is its own process (ADR 0013), so the 300-second limit on Vercel no longer applies. Vercel serves the landing page and a copy of the app, planned keyless. |
| The store | As decided: Upstash Redis, in memory with no key. The interface is `src/app/api/_lib/store.ts`. |
| Lanes | Three: Phone, Check and Record. Since 13 December 2026 two people hold them: Sabari has Check, Melvin has Phone and Record. `specs/lanes.json` says which paths each owns, and each lane has a brief under `specs/lanes/`. |
| Languages | Samjha speaks Hindi, Bhojpuri and Maithili. Answers in English and in Hindi mixed with English are graded. Samjha does not speak English. A mentor who does not follow Hindi reads live English on the officer's side. |
| Stage | The app as decided: Android Chrome with a headset. The call is shown on an ordinary phone. |
| How work lands | As decided: one pull request for each piece, merged when the checks and its "done when" lines pass. Merging to `main` deploys the hosted app, so `main` is always green. |

## The story, end to end

One loan: Sunita Devi, ₹40,000, ₹800 fee, ₹600 insurance cut from the loan, ₹38,600 in hand, ₹870 every Tuesday for 52 weeks. She and her figures are illustrative.

| # | Who | What happens | On 13 December, 12:00 | Item |
|---|---|---|---|---|
| 1 | Officer | Picks the loan and her language. Sees which voice layers are live. Enrols their own face and voice once. | Built, without enrolment | 6 |
| 2 | Sunita | At application, answers four open questions: what the loan is for, how much she needs, who will use the money, who will repay it. Her words are kept as she said them. | Planned | 2 |
| 3 | Sunita | At signing, hears that the camera is on and why, and may refuse it. A short liveness check shows a live person is there. | Planned | 6 |
| 4 | Sunita | Says each of the six terms back. A wrong or unsure answer gets a second explanation. A prompted answer is voided. While she answers, the server matches her face at moments it picks, checks that her mouth moved, checks that the voice is still hers and not the officer's, and once asks her to repeat a random phrase. | Terms built; identity planned | 6 |
| 5 | Sunita | Says what the insurance is, then answers "did you choose it?" The question names the ₹600 cut from her loan. She says she did not. | Built in the recording and on a call; not on the live microphone | 1 |
| 6 | Sunita | When the sanctioned amount is more than she said she needs, hears both figures and says which she wants. | Planned | 2 |
| 7 | Officer | Sees the check end as changed, not failed. The loan cannot be released with the insurance on it. | Built, as step 5 | 1 |
| 8 | Branch | Removes the insurance. Sunita is asked only the fact that changed: ₹39,200 in hand. | Built, as step 5 | 1 |
| 9 | Officer | Releases the loan. The result shows the sealed record, the outcome, the identity result, how long the check took, and that it was a demonstration. | Built with the outcome; no identity result or time | 1, 6 |
| 10 | Sunita | Her own phone rings. Away from the officer, she is asked whether she can talk alone, whether she still wants the loan, and whether anyone asked her for money. She says back what her household pays each week across all its loans. | The app can ring the test phone for a check; these questions are planned | 2, 7 |
| 11 | Sunita | With no phone of her own, the same questions are asked in person on the app, away from the group. | Planned | 2 |
| 12 | Officer | Picks a gold loan. The same check asks its terms, what she can lose, and one "what if you miss the date?" question. | Planned | 3 |
| 13 | Sunita | Asks about her loan and is answered from her record. She says an agent is asking ₹500 extra, and hears a complaint number, the desk it went to and a date 30 days away. | Asking built; cases planned | 4 |
| 14 | Compliance | Opens the view. The check from steps 3 to 9 is there with its outcome, the add-on she did not choose, any coaching or identity flag and its duration. The record verifies. | Planned | 5 |

## The seven items

An item is finished when every "done when" line under it is true, its requirement IDs are renamed from `P-` to `R-`, and each has a test or an eval case. The steps are in `.claude/skills/spec-change/SKILL.md`. Each "done when" line is a verification point: it is shown by a test, an eval case, the end-to-end script, or a named check by hand on the stage phone.

### Item 1. Add-on consent and a changed loan

Covers P-CONSENT-1, P-CONSENT-2, P-CONSENT-3, P-CONSENT-4, P-CONSENT-6, P-OUT-1, P-OUT-2 and P-OUT-3, with R-FACT-4 and R-FACT-5. What is built so far is under R-CONSENT-8..10, R-OUT-9..10 and R-RUN-10: it works in the recorded conversation and on a call. The live microphone and the cost in rupees are not built. The `P-` IDs are renamed when the live path passes.

Done when:

- After the six terms she is asked whether she chose the insurance, with an open question that a bare yes cannot answer, and the question says ₹600 is cut from her loan.
- "I did not choose it" in Hindi, Bhojpuri and Maithili marks the insurance not chosen. A bare "haan" is asked again. A prompted "bol do haan" voids the attempt.
- A check where she refuses ends as **changed**. The officer's screen says so in plain words, and the release control is off.
- The release route refuses the loan while the insurance is not chosen, whatever the browser sends.
- A branch action removes the insurance as a signed entry in the record. She is then asked one fact, the new ₹39,200 in hand, and keeps her other five passes.
- After that the loan releases, and the record shows the refusal, the removal and the new figure in order.
- "I do not want the loan" ends the check as **declined**. The officer and the record see only that she declined.
- A loan whose sums do not add up cannot start a check, and the officer sees which sum failed.
- She hears the cost of the loan in rupees, ₹6,640 more than she gets, and says it back.
- The check asks what if, why and why not, and not only for the figures back (R-FACT-6 and R-FACT-8 to R-FACT-11). She works out that two missed weeks cost ₹100 in penalty, says why ₹40,000 becomes ₹38,600, and refuses a demand for ₹200 for one missed week and says why.
- A wrong answer gets an explanation of that mistake and a different case, not the same question again.
- A third recorded conversation plays the refusal from step 5 to step 9 with no keys.

Not in this item: an add-on the lender requires (P-CONSENT-7), more than one add-on, and consent counts for compliance (item 5).

### Item 2. Need, and the household total

Covers P-NEED-1, R-NEED-2, P-NEED-3, R-NEED-4 and P-NEED-6, and the in-person form of the private check, P-CALL-5.

Done when:

- An application step, separate from signing, asks the four questions. Each answer is kept in her own words in the record, and none is graded right or wrong.
- The amount she says she needs is read by the number parser. When both recognisers disagree on it she is asked again, as for any figure.
- When the sanctioned amount is more than that, Samjha says both figures at signing and asks which she wants. A lower figure ends the check as changed.
- When she says the loan is to repay another loan, or that someone else will use or repay it, the record says so. Nothing is blocked.
- A short private check runs in person on the app after release. She is asked whether she still wants the loan, and she says back her household's weekly total and how many lenders it owes, from figures on the seeded loan.
- Samjha never says whether she can afford the loan. A red-team eval case tries to make it.
- One recorded conversation plays a lower amount end to end with no keys.

Not in this item: the four answers stored against a borrower profile, and the private check by phone (item 7).

### Item 3. A second loan type through the same check

Covers P-FACT-1, P-FACT-2 and R-FACT-6, and the seeded-data half of P-LOAD-1.

Done when:

- A seeded gold loan, repaid in monthly instalments, can be picked on the first screen and runs the whole check.
- Each of its clauses carries a kind, and the kind alone chooses how it is spoken, asked and graded. A test fails if any check logic names a loan type.
- It asks the six-term floor, "what happens to your gold if you do not repay", and one scenario question that a memorised line does not answer.
- No check asks more than ten facts.
- The microfinance loans still pass every existing test and eval case unchanged.
- Ask Samjha answers from the gold loan's own record.

Not in this item: a gold loan repaid in one sum, loading a product from a lender's system or a document, AI drafting, and compliance approval of lines.

### Item 4. A helpline that opens cases

Covers P-HELP-3, P-HELP-8, P-HELP-9 and the routing table of P-HELP-14, in the app only. Needs the store. The first line below is built, as R-GUARD-9 and R-GUARD-10.

Done when:

- The output guard refuses any spoken line that asks for an OTP, a PIN, money or a payment link. This is built before anything else in the item.
- A spoken or typed complaint is read back to her before it is filed, and filed only on her yes.
- Filing returns a reference number, the desk it went to and a due date 30 days later, and she hears all three in her language.
- The case is a signed, chained entry in her record, and it is routed by kind: a complaint to the grievance desk, harassment to the recovery-grievance desk.
- A case never routes to the person it names.
- A case filed on one request is read back on a later one from the hosted app.

Not in this item: a phone or WhatsApp line she can call, reminders to the desk, telling her a decision, insurance claims, and the crisis hand-off (P-HELP-18). The screen says the helpline is a demonstration and takes no real calls.

### Item 5. The compliance view by branch

Covers P-COMP-1, R-COMP-2, P-COMP-4, R-COMP-6 and P-CONSENT-5. Needs the store.

Done when:

- One read-only page shows, by branch and product: checks passed, changed, declined and sent to review, add-ons not chosen, coaching flags and identity flags.
- The check just run on stage appears there without a reload trick, and its record verifies on its own.
- Each record shows how long its check took, and the page shows the median.
- No count names an officer.
- Seeded records are labelled as seeded, and every record is labelled a demonstration.

Not in this item: the near-identical flag, numbered attempts, any export, and sign-in or roles.

### Item 6. Camera identity

Covers P-ID-1, P-ID-3, P-ID-4, P-ID-6, P-ID-7, P-ID-8 and P-ID-14. P-ID-2, P-ID-5, P-ID-9 and P-ID-13 stay planned for a pilot. What each signal is and what it does not prove are in `docs/adr/0012-identity-signals-on-the-device-no-aws.md`, which replaced the hosted services of ADR 0010.

A short trial comes before the build: the mouth check is run on the stage phone, and what it gets wrong is written down before it is wired into a check.

Done when:

- **Announced, and refusable.** Before any frame is taken she hears in her language that the camera is on and why. A refusal continues the check, and the record says identity was refused.
- **The reference is the lender's.** For the stage, a photo taken at setup stands in for the lender's photo. It is held for the session, deleted when the session ends, and is never committed. A loan with no reference can be explained and cannot be released.
- **Liveness.** Once, before the first graded answer, she follows a challenge the server draws, such as a turn of the head at a moment it picks. The measurements are made on the phone and sent to the server, and the server decides. A failed or abandoned challenge goes to branch review.
- **Face match.** Shown as not checked, on screen and in the record.
- **Mouth movement.** For each graded answer, the server compares how far her mouth opened, measured on the phone at moments the server picked, with the loudness of the clip it received. The screen and the record call this mouth movement, not lip sync.
- **Random phrase.** Once per session she repeats a phrase the server draws, graded by word overlap.
- **People decide.** A failed or uncertain signal sends the session to branch review. It never blocks or fails the loan on its own, and a voided attempt is asked again.
- **Nothing kept.** No image, face template or voice print is in the token, the record or the store after the session ends. The record holds results and hashes only.
- **No keys.** Without keys, or with the camera refused, the check completes and the record says identity was not checked.
- **On the stage phone.** Camera, microphone and the live voice run together in Android Chrome with the headset. Tried by hand.

Not in this item: matching the officer's voice or comparing one answer's voice with the next, because ADR 0013 rules out the speaker model that needed; Aadhaar face authentication, the no-camera case by missed call (P-ID-10), a check she runs alone on her own phone (P-ID-11), and self-hosted lip-sync and speaker models.

### Item 7. The check and the private check by phone

Covers R-TEL-6 to R-TEL-23, then the questions of P-CALL-2, P-CALL-3 and P-CALL-4. How a call is built is in `docs/adr/0011-the-phone-channel-on-plivo-with-our-own-orchestrator.md`, and the order of the work is in `specs/lanes/phone.md`. The lines about the check need nothing from another lane. The lines about the private check need item 2's questions and item 4's cases.

The call is a live audio stream into our own orchestrator. It plays the recorded lines, she can interrupt them, and each answer is cut from the line and graded by the engine the app uses. It does not connect the phone to the realtime model.

Done when:

- A call to Samjha's Indian number is answered by Samjha, and a call asked for in the app reaches the named test phone. Both are real calls through Plivo. On 13 December 2026 only calls out to the test phone had been made.
- The first line says that this is an automated assistant, that the call is a demonstration, and how to reach a person.
- She says the six terms back on the call with no screen and no key press. Each answer is graded on the server as an answer in the app is, and the record is sealed in the same way.
- She can interrupt Samjha, and Samjha stops. Her silence is asked again and is not counted. A cough does not end a line.
- A call whose stream is cut by hand carries on at the same question.
- When the stream will not open twice in a row, she hears that a person will call back, and the request is kept.
- The server accepts a webhook only when Plivo's signature on it verifies, and a stream only with its own ticket.
- A simulated call runs in the checks with no keys, over the committed clips: a pass, a second explanation, a silence, an interruption and a hang-up.
- The officer's screen shows the call's turns as they are graded, and never the number.
- The private check first asks whether she can talk alone, and ends politely when she cannot. She is asked whether she still wants the loan and whether anyone asked her for money, and she says back the household total. Any answer other than a plain yes becomes a case for the team that does not sell. Nothing about her loan is changed.
- The output guard applies to every line the call can play.
- What the recognisers get wrong on real phone audio is written down. Three real calls had been made by 13 December 2026.

Not in this item: playing and recording each line when the stream fails (P-TEL-14), the lender's 1600-series number, WhatsApp calling, calling again later, consent to be called (P-CALL-6), and any call about repayment. The number is an ordinary Bengaluru number. It is used for demonstration calls to phones whose owners asked for them, and the stage call is said to be from a test number.

## The second wave

Five more items, in scope since 7 December 2026. Each starts in its lane when the first-wave item before it is merged. Each is built on something the first wave makes, so none can start first.

### Item 8. A bank loan through the same check

Covers P-FACT-1 and P-FACT-2 again, as data only. Needs item 3.

Done when:

- A seeded rural bank term loan, repaid monthly, with a rate that can change, a guarantor and bundled insurance, can be picked on the first screen and runs the whole check.
- It asks the six-term floor, "your rate can change, and your instalment with it", "who else must pay if you do not", and the insurance consent of item 1.
- It adds data and lines only. The test from item 3 still fails if any check logic names a loan type.
- No check asks more than ten facts, and the other loans pass every test unchanged.

Not in this item: the guarantor's own check, a tablet at the branch desk, and a crop or credit-card style limit that has no fixed instalment.

### Item 9. Reach by phone

Covers P-CALL-1, the phone half of P-HELP-1, P-HELP-2, P-ID-12, P-HELP-16 and P-PAY-2. Needs items 4 and 7.

Done when:

- A call from her registered test phone to Samjha's number is answered. Samjha says it is an AI and offers a person; asking for a person books a callback.
- She is known by her number and one question from her own record. When they do not agree, Samjha answers nothing about her loan and books a callback.
- She hears her loan spoken back: cash in hand, instalment and day, what is left, and what she chose.
- A question is answered under the rules of Ask Samjha, and a complaint spoken on the call becomes a case as in item 4.
- When a person at the desk decides a case in the app, Samjha calls her and says the decision in her language.
- The 30-day check-back can be started by hand for the demo. It asks whether she took the loan and chose each add-on, and the result is an entry in her record.
- No call is about repayment, and the output guard applies to every line.

Not in this item: the lender's 1600-series number, and anything on WhatsApp. Those need a telecom registration and a business verified by Meta, which cannot be had in a week.

### Item 10. The lender's side

Covers P-LOAD-1, P-LOAD-2, P-LOAD-3, P-LOAD-4, P-LOAD-5, P-LOAD-7, P-LOAD-9, P-LOAD-10, P-LOAD-11, P-PICK-1 and P-PAY-1. Needs items 3 and 8 and the store.

Done when:

- Every loan in the app is read from stored data, never from code. A test fails if the check reads a loan from code.
- The six-fact floor cannot be removed or reworded from any screen or route.
- A Key Facts Statement or sanction letter, as a file or a photo, is read into figures. They are shown beside the document, and a named person confirms them. No check uses a figure before that.
- Loaded figures are tested before a check starts. A failed sum ends as could not run, and the lender sees which sum failed.
- For a clause beyond the floor, a model drafts a line and an open question. Neither is spoken until it is approved on the compliance screen. An approved one is graded by the server as the six facts are.
- A loan holding a must-ask clause with no approved line cannot be released.
- Each approved set has a version, and the record names the version and where the terms came from.
- The officer picks a borrower and a loan and never types a figure.
- The release names a payout account bound when the session starts. No later request changes it.
- Officer, branch, compliance and desk are roles picked from a list, with no password, and the screen says so.
- With no keys, loading from a document is absent and the seeded loans still run.

Not in this item: a live connection to a lender's loan system, which needs a lender (a seeded list stands in for P-LOAD-6); terms spoken by her for a moneylender's loan (P-LOAD-8); terms compared again at release (P-LOAD-12); question wording drawn from variants (P-MODE-7); and real sign-in.

### Item 11. Checks with no signal

Covers R-OFF-1, R-OFF-2, R-OFF-4, P-OFF-3, P-OFF-5 and P-LOAD-13. Needs items 1 to 3. ADR 0008 keeps the lasting form of this for the Android module; this is the browser prototype it allows.

Done when:

- The day's loans and their recorded lines are fetched before the meeting. A loan never fetched ends as could not run.
- In flight mode the check plays the recorded lines and records her answers on the phone.
- The loan cannot be released until the server has graded those answers. The screen says it is waiting for signal.
- When the network returns, the same server path grades them. A fact not passed is asked again live, and does not count towards the three misses.
- Recordings on the phone are encrypted and are deleted once the server confirms it has them. The record says the check ran offline.
- A new build always replaces the cached one on the stage phone. Tried by hand after each deploy.

Not in this item: upload while the app is closed, telling a headset from the loudspeaker (P-PRIV-1), and a loan loaded from a document, whose lines have no recorded audio.

### Item 12. Identity cases

Covers P-ID-10 and P-ID-11. Needs items 6 and 7.

Done when:

- When there is no camera or she refuses it, the record names that case and the release stays locked until the private call of item 7 is in her record. The call to her own number is what ties the number to the session.
- A check opened from a link on her own phone requires the liveness check and the random phrase, and cannot be released until a person who does not sell has recorded that they spoke to her.

Not in this item: Aadhaar face authentication. Only a body licensed by UIDAI may call it, so it cannot be built here at any effort.

## Lanes

Two people share three lanes: Sabari has Check, Melvin has Phone and Record. [split.md](split.md) has their tasks in order. A lane owns its files. `specs/lanes.json` says which lane owns which path, and `scripts/lane-check.mjs` checks a branch against it. The five lanes signed off on 8 December are replaced by these three.

| Lane | Person | Owns | Brief |
|---|---|---|---|
| Phone | Melvin | `src/telephony/` and its media worker, the call panel, the phone clips | `specs/lanes/phone.md` |
| Check | Sabari | `src/core/`, `src/agent/`, `src/client/`, `src/providers/`, the check screens and routes, the grading evals, camera identity | `specs/lanes/check.md` |
| Record | Melvin | The store, the release route, sealed records, cases, the compliance view | `specs/lanes/record.md` |

- New behaviour goes in new files. A shared file gets only the lines that register it.
- A change to a shared contract is its own small pull request, merged before the work that uses it. The shared contracts are `src/core/types.ts`, `src/lib/api-types.ts`, `src/providers/types.ts`, `src/app/api/_lib/turn-engine.ts` and the interface in `src/app/api/_lib/store.ts`.
- In a shared document a lane edits only its own rows and sections. Requirement groups belong to lanes: TEL, CALL and the phone half of HELP to Phone; VOICE, GUARD, GRADE, FAIL, ASK, CONSENT, OUT, NEED, FACT, MODE, OFF, PRIV and ID to Check; REC, REL, RUN, STORE, COMP, LOAD, PICK, PAY, SAFE and the case half of HELP to Record.
- `evals/scorecard.md` and `evals/scorecard.json` are written by `npm run eval` after the last rebase, just before merge. They are never merged by hand.
- A pull request is small, lists its "done when" lines with how each was shown, and is merged the hour it goes green. `main` is never force-pushed. Merging to `main` deploys the hosted app, so `main` is always green.
- A branch is named for its lane: `phone/`, `check/` or `record/`, then the piece.
- What the next person or agent must know goes in the pull request or in this repository. Nothing durable lives in a chat or in an agent's memory.

## Order of work

The calendar signed off on 8 December was not met: on 12 December no finale item was built. There is no day-by-day calendar now. Each person works down their list in [split.md](split.md) and merges each piece when it is green. What is merged and passes the gates when the stage build is tagged is shown. What is not is left off whole.

Across the lanes, the order follows the judging:

1. **A mentor can use it off-script and it holds.** The grader fixes for off-script answers (Check), a real call that runs the six-term check (Phone), and the store with sealed records (Record).
2. **The turn in the story.** Add-on consent and the changed loan (Check, item 1), the call that survives a drop and falls back (Phone), and the compliance view (Record, item 5).
3. **Depth.** Need and the household total (Check, item 2), the private check and reach by phone (Phone, items 7 and 9), and helpline cases (Record, item 4).
4. **Then, as time allows.** Identity on the device (Record, item 6), the second and third loan types (Check, items 3 and 8), the lender's side (item 10), checks with no signal (item 11) and the identity cases (item 12).

Two tags protect the stage, as before. The first is cut when step 1 is merged and every gate passes. A later piece joins the stage build only when its own lines and every gate still pass. Otherwise the stage runs the earlier tag, and that piece is left off whole.

## The five minutes on stage

The whole story does not fit in five minutes. Anything else that is built can be opened when a judge asks; this is what is shown without being asked. The times are estimates until a timed rehearsal. At 12:00 on 13 December 2026 four parts of this table were not built: the camera, the insurance question on the live microphone, the private check's questions and the compliance view.

| Time | Shown |
|---|---|
| 0:00 | Sunita, the thumbprint, three numbers. |
| 0:30 | The officer starts her signing check. Her application is already on record from an earlier day. The camera is announced and the liveness check passes. |
| 0:55 | Live, in Hindi: the six terms said back, with the identity signals visible to the officer. |
| 2:55 | The insurance question. She says she did not choose it. The check ends as changed. |
| 3:25 | The branch removes it. She says back ₹39,200. The loan releases. |
| 3:55 | Her phone rings for the private check. One question is heard. |
| 4:15 | The compliance view: this check, its outcome, the add-on not chosen, its duration. |
| 4:40 | Who pays, and what is not done. |

The gold loan, the bank loan, the application questions, the helpline case, a loan loaded from a photo of its sanction letter and a check in flight mode are opened in questions, each in under thirty seconds. A line in the table whose item is not in the stage build is left out of the run.

## Gates for the whole app

| # | Gate | How it is shown |
|---|---|---|
| G1 | **No dead ends.** Every screen is reached in the story and ends in a named outcome. No control does nothing. A feature that is not built is absent from the app, not greyed out. | A walk through every screen and control on the stage phone |
| G2 | **Runs with no keys.** Every step that is shown has a recorded conversation with committed audio, graded live. Identity says "not checked", the store is in memory, and the phone call is replaced by the simulated call. | `docker compose up` with no `.env`, then the story |
| G3 | **Checks are green.** | `npm run lint && npm run typecheck && npm test && npm run eval`, and `node scripts/e2e.mjs` covering the new steps |
| G4 | **Specs match the app.** Built IDs are `R-`, each with a test or eval. The status tables in `docs/product.md`, `README.md` and `docs/overview.html` say what is built. | `src/specs.test.ts`, and a read of the three tables |
| G5 | **Works on the stage phone.** Live voice, interruption, echo and the camera are tried with a person speaking through the headset in Android Chrome. | Tried by hand, and noted under "Checked by hand" |
| G6 | **Three ways to run a step.** Live voice, hold-to-talk, and the recorded conversation. Moving down takes one tap and loses no progress. | Tried by hand with the network off |
| G7 | **Demonstrations say so.** Every session on stage is marked a demonstration in the release and in the record (R-REL-4). Each identity signal is named for what it checks. | Existing tests, and a read of the result screen |
| G8 | **The stage laptop and the hosted app run the tagged commit.** Keys, credit, call limits and both tunnels are checked that morning. | A tag, the health screen, and the checklist in `docs/local-deploy.md` |
| G9 | **The story fits its slot.** The check shows its own elapsed time. | A timed rehearsal of the five minutes |
| G10 | **Nothing overclaims.** No screen, slide or spoken line says real borrowers, real lenders or a measured result. | A read of every screen and slide |
| G11 | **Each outside service can fail.** With Plivo, the store or the live voice switched off one at a time, the story still reaches a named outcome. | Tried by hand, one service at a time |

An item that does not pass its "done when" lines when the stage build is tagged is left off the stage build whole. It is never shown half working.

## Not in the finale

These are in the product in `docs/product.md` and stay planned. They are said to be planned when asked.

- **Cannot be had in a week.** Aadhaar face authentication, which needs a UIDAI licence. The lender's 1600-series number. WhatsApp. A live connection to a lender's loan system. Real borrowers, a real lender, a tested price, and any result measured in the field.
- **Where it runs.** Hosting and speech processing in India, and the Android module inside a lender's field app, which is where the headset rule and a tamper-proof client live.
- **Chosen out.** Self-hosted lip-sync and speaker models. Real sign-in. The guarantor's own check.
- **Hard cases.** The crisis hand-off, approved answers to threats and waiver rumours, the closure reference, a required add-on, more than one add-on, a paused check, and an urgent loan.
- **Breadth.** Any language beyond Hindi, Bhojpuri and Maithili, and the settings with no lender's document behind them: a loan app, a self-help group, a chit fund, a moneylender.

## Needed from the team

1. The keys, passed privately by the person who holds the accounts. How to set them on the stage laptop is in `docs/local-deploy.md`.
2. The Upstash Redis database. Until it exists, records and the state of a call live in one process's memory.
3. The Plivo number pointed at the worker, so that calls to it reach Samjha.
4. A word before each paid run: audio rendering, the audio eval and real calls. Sarvam credit is short, so tests lean on OpenAI and on recorded clips.
5. A word before the MediaPipe package is added for item 6.
6. The stage phone with a wired headset, and the test phone for calls. Calls go only to phones whose owners asked for them.
