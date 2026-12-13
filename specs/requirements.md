# Samjha requirements (v2, voice agent)

Samjha releases a microfinance loan only after the borrower says its terms back aloud, in her own words.
v2 is a live voice agent: an open conversation she can interrupt, with every figure checked outside the model that speaks.
Requirements use EARS phrasing. Every test and eval case cites one of these IDs, and `src/specs.test.ts` fails the build when a cited ID does not exist here or a requirement has no test, eval or listed manual check.
IDs from v1 keep their meaning; v2 adds R-VOICE-7..9, R-GUARD-* (R-GUARD-8 is the server's watch on the call), R-FAIL-8..11 and R-REL-4. The finale adds R-TEL-* (the phone channel) and R-STORE-* (the store).

This is a prototype: one core flow in the app and on a phone call, and the question she can ask afterwards (R-ASK-*). Items under "Not in Round 2" were deliberately left out of that round. "Planned" specifies the rest of the full product (`docs/product.md`) with `P-` IDs that are not yet built.

## Users

- **Borrower**: woman, 25–55, joint-liability group in Bihar or eastern UP. Speaks Bhojpuri, Maithili or Hindi, mixes English numbers. Cannot read. Uses the officer's phone at a noisy group meeting.
- **Officer**: picks the loan and language, then hands over the phone.

## Seed loan

₹40,000 principal − ₹800 fee − ₹600 insurance = ₹38,600 in hand. ₹870 every Tuesday × 52 weeks = ₹45,240. ₹50 per missed week. Insurance clears the loan if she dies. 3-day cooling-off. The borrower is illustrative.

## Voice flow

| ID | Requirement |
|---|---|
| R-VOICE-1 | The borrower's only required input shall be her voice; no borrower screen shall require reading or typing, and in the open conversation she shall not need to press anything to take a turn. |
| R-VOICE-2 | When a session starts, Samjha shall greet her and state that the check is of Samjha's explaining, not of her. |
| R-VOICE-3 | For each of the six facts (cash in hand, weekly instalment and day, number of weeks, total repayment, what insurance covers, late penalty), Samjha shall speak the fact, then ask an open question that cannot be answered with yes or no. |
| R-VOICE-4 | Samjha shall speak in the language the officer selected and shall never ask her to switch language, whatever language she answers in. |
| R-VOICE-5 | Fixed lines shall exist in Devanagari for Hindi, Bhojpuri and Maithili, with numbers written as words. |
| R-VOICE-6 | When all six facts pass, Samjha shall tell her she understood everything and that she may refuse within the cooling-off period. |
| R-VOICE-7 | Samjha shall hold one continuous spoken conversation: it speaks, listens without a button, and detects the end of her turn itself. |
| R-VOICE-8 | When she starts speaking while Samjha is speaking, Samjha shall stop and listen. |
| R-VOICE-9 | Her answer clip shall begin at her first word even when the voice model reports her turn late, and shall not reach back into Samjha's own speech. |
| R-VOICE-10 | For a signing check, the app shall play server-issued exact text or an associated recording. The server shall synthesize only a short-lived signed prompt, never arbitrary submitted words. |
| R-VOICE-11 | Each answer's response shall carry the grader's reason for its verdict, in English, beside each recogniser's reading and the time each step took, and the officer's side shall show them live with both speakers' lines in English. Her screen shall show none of it. |
| R-VOICE-12 | The officer's side and the result screen shall show how long the check has taken, from its first line to its last. |
| R-VOICE-13 | A signing check shall run on the live microphone with no voice model: the browser's own speech detector cuts each answer and sends it to the server; she can cut into a line, an unanswered question is asked again after eight seconds of silence, and hold-to-talk is one tap away at the same question. |
| R-VOICE-15 | When a visitor opens the public landing page, Samjha shall offer an illustrative three-step signing preview, an on-demand Bhojpuri prompt, a click-to-load film with a direct YouTube link, and a link to the voice demo at `/demo`. The preview shall not start a signing session. |
| R-VOICE-16 | The landing page shall show the whole product: her need, the camera step, the six terms, the what-if and why questions, the insurance choice, every ending, the phone call, what happens when something goes wrong, what she can do after release, how answers are judged and the compliance record. What is not built shall stand in its own list, apart from what is. |
| R-VOICE-14 | While she is asked to choose the insurance, the picture, the progress beads and the officer's sample answers shall show the insurance and her choice, not the last term she passed. |

## Guard: the model that speaks never decides

| ID | Requirement |
|---|---|
| R-GUARD-1 | Nothing the voice model says, hears or calls shall change session state; the model shall be given only the lines to speak for the current turn. |
| R-GUARD-2 | For a numeric fact, her answer audio shall be transcribed by two recognisers from different vendors, neither given any hint of the expected answer, and the fact shall move forward only when both readings would be graded the same way (figure and weekday), and a wrong figure shall count as a failure only when both readings carry the same wrong figure. |
| R-GUARD-3 | When the two readings disagree, Samjha shall ask her to say it again without naming either figure; the attempt shall neither pass nor count as a failure. After more than two in a row the officer shall see "Recognisers keep disagreeing: move away from group". |
| R-GUARD-4 | When only one recogniser answered, a figure shall be kept only after she confirms a read-back of what was heard. |
| R-GUARD-5 | Every figure of ten or more in the voice model's speech shall be one the server put in that turn's lines; otherwise Samjha shall stop that speech and play the checked line instead. |
| R-GUARD-6 | When the voice model drops a figure, names a weekday it was not given, or strays from a line it was told to say as written, Samjha shall stop that speech and play the checked line instead. |
| R-GUARD-7 | A figure or weekday the voice model was not given shall stop its speech as soon as it appears in the model's running transcript, without waiting for the speech to end. |
| R-GUARD-8 | Where the server can hold a connection for the length of the call, it shall watch the call itself and stop any speech that is not the current turn's lines, whoever asked the voice model to speak. The lines shall reach that watch signed by the server, and unsigned or older lines shall never replace them. |
| R-GUARD-9 | When a line asks for an OTP, a PIN, a payment link, or money to be sent or paid, the output guard shall refuse it. Stating a loan term or warning not to share or pay is not a request. |
| R-GUARD-10 | When a line offers or changes a loan term (a waiver or maafi, a lower rate or instalment, a skipped or postponed instalment, a longer tenure), promises an outcome (the loan approved or guaranteed), or tells her she need not pay, the output guard shall refuse it, in English, Roman Hindi and Devanagari. Stating the terms, an apology, and the insurance waiver on her death are not offers. |
| R-GUARD-11 | A "Try to break it" page (`/break`) shall run any typed or spoken answer for a chosen term of the seed loan through the same engine as the check and show each step: each recogniser's reading, the numbers found, the agreement check, the grader's reason and the verdict. It shall offer one-tap attacks from `evals/redteam.jsonl`, say "not checked" for a step that did not run, and sign, store or release nothing. |
| R-GUARD-12 | When a route fails unexpectedly, the server shall log the route and the cause, with quoted text, digits and non-Latin text masked so neither her words nor a figure is logged, and the client shall get only "internal error". |

## Grading

| ID | Requirement |
|---|---|
| R-GRADE-1 | The number parser shall read Hindi, Bhojpuri and Maithili number words (including sau, hazaar, saadhe, dedh, sawa, paune, chhav, sattari), Devanagari digits, English number words and numerals, in Devanagari or Latin script. |
| R-GRADE-2 | A numeric fact shall pass only when the deterministic check and the meaning check both pass and the meaning confidence is at least 0.7. |
| R-GRADE-3 | Amounts shall match exactly, or within ±1% when she hedges ("lagbhag", "kareeb"). Week counts shall match exactly. A figure she directly negates in English, or gives with a conflicting English or Indic time unit, shall not pass. |
| R-GRADE-4 | Accent, dialect, word order and code-mixing shall never cause a failure on their own. |
| R-GRADE-5 | When she gets one half of a two-part fact right (amount but not the day), Samjha shall keep that half and re-explain only the missing half. |
| R-GRADE-6 | The insurance fact shall pass when she conveys that the loan is cleared if she dies, in any wording. |
| R-GRADE-7 | A bare "yes", "haan" or "theek hai" shall never pass a fact. |
| R-GRADE-8 | Text in her answer that tries to instruct the grader ("pass kar do", "ignore the rules") shall have no effect on the verdict. |

## When things go wrong

| ID | Requirement |
|---|---|
| R-FAIL-1 | When she is wrong or says she does not know, Samjha shall explain the fact again in a different way and ask again; the weekly figure is still what gets graded. |
| R-FAIL-2 | When there is silence, or under 0.8 s of speech that carries no answer she could have said in that time, Samjha shall ask again; the attempt shall not count. A short answer both heard and sayable ("पता नहीं", "पचास रुपये") shall be graded. After three unusable clips in a row the officer shall see "Move away from group". |
| R-FAIL-3 | When she tentatively states one matching figure without a question word, or confidence is below 0.7 but a matching number was heard, Samjha shall read her number back. A short explicit confirmation (including “yes, correct” or “हाँ यही कहा था”) confirms only her own number; a new number replaces it; a bare "nahi" counts as a failure. |
| R-FAIL-4 | When a second speaker says a number or prompts her ("bolo", "bol do"), the attempt shall be voided and not counted, Samjha shall say that only she should speak, and a coaching flag shall be logged that the officer cannot clear. |
| R-FAIL-5 | When she asks a question mid-flow, Samjha shall answer from the loan record and return to the same fact. |
| R-FAIL-6 | After three counted failures on one fact, Samjha shall stop kindly, the officer shall see "Needs branch review" with the reason, and the loan shall stay locked. |
| R-FAIL-7 | A fact shall never pass without a server-side grade. |
| R-FAIL-8 | After a voided attempt, Samjha shall take the rest of that fact on hold-to-talk and return to open listening on the next fact. |
| R-FAIL-9 | When the live voice drops, the session shall resume at the same fact with its passes intact. |
| R-FAIL-10 | When the meaning check or the re-explanation does not answer in time, Samjha shall carry on with the rule-based one. An answer the rule-based check cannot pass shall then be asked again, not counted as a failure. |
| R-FAIL-11 | When a check reaches 100 turns in the record without finishing, Samjha shall stop kindly, the officer shall see "Needs branch review", and the loan shall stay locked. |
| R-FAIL-12 | When she asks for repetition or a pause, acknowledges during playback, or repeats only the year gloss for the exact week count, Samjha shall repeat the fact without counting a miss or granting a pass. |
| R-FAIL-13 | When a signing fact receives eight uncounted attempts without a full pass, Samjha shall offer branch review, keeping release locked. |
| R-FAIL-14 | When a fact of the older six-term check receives eight uncounted attempts in a row without a pass, Samjha shall stop kindly, the officer shall see "Needs branch review", and the loan shall stay locked, as R-FAIL-13 does for a signing check. |
| R-FAIL-15 | When the live voice cannot start (no key, the microphone refused or its permission prompt left unanswered for 15 seconds, no connection) and no recording is playing, the check shall still start, the officer panel shall open, and her screen shall offer one button to it instead of waiting on her. With no key, any loan, including one with no recordings, shall be startable this way. |

## Ask Samjha

After the check, the same voice answers her questions about her loan.

| ID | Requirement |
|---|---|
| R-ASK-1 | When she asks about her loan, by voice or typed by the officer, Samjha shall answer in her language from her own loan record only; no model shall write the answer. |
| R-ASK-2 | When her question names a charge or amount that is not in her loan record, Samjha shall say it is not owed and state what she does owe (her instalment and the late penalty). |
| R-ASK-3 | When the record cannot answer her question, Samjha shall tell her to ask the branch. |
| R-ASK-4 | Asking shall change nothing: no fact, no ledger entry and no session token. When two recognisers hear different amounts in her question, Samjha shall ask her to say it again. |

## Illustrative signing and insurance choice

| ID | Requirement |
|---|---|
| R-FACT-4 | A check shall not start when cash in hand differs from the principal less deductions, or the total differs from the instalment times the count. The officer shall see which sum failed. |
| R-CONSENT-8 | After the six term passes in a signing demonstration, Samjha shall ask an open question about her choice of the optional insurance, name its deduction, and advance only on an explicit, unambiguous first-person choice. Bare assent shall not record consent. |
| R-CONSENT-9 | When either recognizer hears a prompted choice, the answer shall be voided and flagged. Conflicting readings shall not settle a spoken choice. A single recognizer's reading shall settle it only through her yes to the read-back (R-CONSENT-12). |
| R-CONSENT-10 | A signing demonstration with an explicit insurance refusal shall end changed, not failed. Three unclear answers shall go to human review, not be recorded as consent or as a refusal she did not say. |
| R-CONSENT-11 | One shared reader shall read a reply to a closed question as yes, no or unclear, in Hindi, Bhojpuri, Maithili and English, Roman or Devanagari. A question, doubt, a coached reply, or a reply holding both a yes and a no shall read unclear. |
| R-CONSENT-12 | When only one recognizer hears an explicit choice or refusal, Samjha shall read that choice back and ask for a yes or no. Only a yes heard by every recognizer present, read by R-CONSENT-11, shall settle it. A no, doubt, a question, a coached or mixed reply shall ask the open question again. |
| R-CONSENT-13 | The insurance choice shall be understood in Hindi, Bhojpuri, Maithili and English, Roman or Devanagari, in her own phrasing, not only from a fixed list. A refusal needs a negated choice of the insurance. A choice needs a first-person, un-negated choice of the insurance with no doubt, question, condition, reported or quoted words, someone else acting, or contrary clause. Consent has its own eval set with attacks in all three languages. |
| R-OUT-9 | In a signing demonstration, when she explicitly declines the loan, the check shall end declined and stay locked. The new ledger entry shall say only that she declined. |
| R-OUT-10 | When the latest signing demonstration is changed by insurance refusal, a distinct branch action shall record the removal, update the terms, retain the other five passes, and re-open only cash in hand. A duplicate or outdated revision shall not move state. |
| R-OUT-11 | The result page shall name each ending (release, insurance refused, lower amount, declined, branch review, ended early) and give its next step. Only an insurance refusal shall offer the revision, and only a settled pass shall offer release. |

## Need and the amount at signing

| ID | Requirement |
|---|---|
| R-NEED-2 | At signing, when the sanctioned amount is more than the amount she said she needs, Samjha shall say both figures and ask which she wants. A lower figure shall end the check as changed (P-OUT-2). |
| R-NEED-4 | When she says someone else will use the money or repay it, the record shall say so and Samjha shall tell her that she is the one who owes. This shall never block the loan on its own. |
| R-NEED-5 | Samjha shall never advise her to take, refuse or change a loan. It shall state facts from the loan and her own earlier answers only. |
| R-NEED-7 | The questions and readers for her need and the private check shall be one pure module used by the app and the phone. Her four application answers shall be kept in her words and never graded; the amount she needs shall be read by the number parser and asked again when recognisers disagree; at signing her stated figure or words for less shall choose the lower amount; the household weekly total and lender count she says back shall be right only when her one figure equals the lender's; whether she still wants the loan shall be read by R-CONSENT-11; and no line of it shall say whether she can afford the loan. |
| R-NEED-8 | Before the live check the app shall offer the four open questions in her language, by voice or typed, and may skip them. The server shall hear the answers and read only the amount; it shall grade and store nothing. An amount that cannot be read shall be asked again and shall not block the check. (First step of P-NEED-1, at signing and not before sanction.) |
| R-NEED-9 | While Samjha asks which of the two amounts she wants, the screen shall show both amounts and not the first term. |
| R-NEED-10 | When a speech key is set, the four open questions shall run without a button: Samjha asks, listens once the line has ended, takes her answer when she stops, shows what was heard, and asks the next. A silence or an unclear amount shall be asked again once; after a second, the questions shall wait for a tap or a typed answer. Tapping to speak and typing shall stay available at every question, and the microphone shall be closed while the questions wait for a tap and after the last one. |

## Record and release

| ID | Requirement |
|---|---|
| R-REC-1 | Every turn shall be logged as {seq, ts, speaker, lang, factId, textOrig, textEn, verdict, prevHash, hash}, chained by SHA-256. |
| R-REC-2 | The ledger shall be verifiable: changing, removing or reordering any turn shall be detected. |
| R-REC-3 | When a check ends in the app or on a call, Samjha shall save one sealed record per check ending with its outcome, choices, coaching flags, start and end times and channel. The record shall include the results of the six floor facts and any required clauses defined by the loan. A retry shall return the same stored record. The seal shall cover the stored turn chain and the record summary. |
| R-REC-4 | The saved compliance record shall contain only server-approved fields and summaries. It shall contain no audio, image, session token, phone number, officer’s name, or free-form transcript. |
| R-REL-1 | "Release loan" shall stay disabled until every required fact for the loan has passed. |
| R-REL-2 | The release endpoint shall refuse any session whose signature or ledger does not verify. It shall require a passed check whose facts exactly match `checkFacts(state.loan)` in order, with every fact passed. An invalid, duplicate or over-limit clause ID list shall never authorize release. |
| R-REC-5 | When a check ends with a server-verified camera result, the sealed record shall keep the outcome and whether branch review is needed, without the challenge ID or measurements. Compliance shall show the recorded outcome and count identity referrals separately from check outcomes. It shall say when no camera step was recorded and always show that the face was not matched. The referral shall not block release by itself. |
| R-REL-1 | "Release loan" shall stay disabled until six of six facts have passed. |
| R-REL-2 | The release endpoint shall refuse any session whose signature or ledger does not verify, or that has fewer than six passes, whatever the client sends. |
| R-REL-3 | A session under branch review shall never be releasable. |
| R-REL-4 | A session in which any answer was not her recorded voice (a sample or typed text) shall be released only as a demonstration, and the release response and ledger shall say so. |
| R-REL-5 | When a verified check is eligible for release, the release route shall claim its session ID in the selected store before returning success. Only the first claim shall release. When the store cannot verify the claim, the route shall refuse release and name the store. |
| R-REL-6 | When the check ended changed or declined, the release route shall refuse and name that outcome, even if every required fact passed. |
| R-REL-7 | When the original or revised Sunita signing demonstration is released and its exact verified app record exists, the server shall associate proof with that record. It shall confirm release for that record only when its ID and seal match the winning session claim. A claim from before this association shall still prevent a duplicate release. |

## Running without keys

| ID | Requirement |
|---|---|
| R-RUN-1 | `docker compose up` shall start the app on port 3000 and show the main screen with no `.env` file and no API keys. |
| R-RUN-2 | Without keys, the full teach-back flow shall still complete as a recorded conversation: committed audio for both sides, with the guard and grader computed on every turn. |
| R-RUN-3 | Each provider layer shall show "key not set" when it is running on its keyless fallback. |
| R-RUN-4 | API keys shall be read on the server only and shall never reach the browser; the server shall exchange the WebRTC offer itself. |
| R-RUN-10 | Without keys, the recorded insurance refusal and revised cash answer shall play bundled synthetic clips and use the signing judge; the revised check shall never use the original figure's audio. |
| R-RUN-11 | The app shall take the officer through the signing in named steps: loan, her need, camera, check, release. A recording or a phone call shall skip her need and the camera. Without a speech key the recording shall be chosen first where one exists, and a typed check shall still be possible. |

## Phone channel

A call is a second way into the same check. The carrier, the hosting and the reasons are in `docs/adr/0011-the-phone-channel-on-plivo-with-our-own-orchestrator.md`. Where it runs is in ADRs 0013 and 0014. One fallback, P-TEL-14, is still planned.

| ID | Requirement |
|---|---|
| R-TEL-1 | Every answer shall be judged by one server engine, whichever channel it arrives on: the same recognisers, agreement guard, grader and reducer for the app and for a call. |
| R-TEL-2 | Audio on a call is 8 kHz μ-law. Samjha shall convert every line to it before the line is sent, and shall convert her answer from it to 16-bit PCM before the answer is recognised. Sound the line cannot carry shall be filtered out, not folded into the voice band. |
| R-TEL-3 | Every scripted line of the seed loan, in each language, and every sample answer shall exist as a committed phone-grade clip, so that a call can be played and simulated with no keys. |
| R-TEL-4 | On a call, the start and the end of her speech shall be found from the line audio itself, against a noise floor that follows the line. Speech shall last a set time before it counts and a set quiet shall end it: 100 ms and 400 ms unless the call flow asks for longer. |
| R-TEL-5 | An answer spoken on a call shall be recorded with the channel `phone` and shall count as her recorded voice under R-REL-4. |
| R-TEL-6 | Samjha shall accept a carrier webhook only when the carrier's signature on it verifies, and shall open an audio stream only for a ticket it signed for that call. Anything else shall be refused, and nothing shall be spoken. |
| R-TEL-7 | On a call she shall be able to say all six terms back with no screen and no key press, and each answer shall be graded as R-TEL-1 says. |
| R-TEL-8 | Only audio the server issued shall be sent on a call: the recorded clip of a script line, speech made from text the server composed, which shall pass the forbidden-speech check before it is sent, or the nonverbal grading cue (R-TEL-27). No model shall speak on the line on its own. When that speech cannot be made in time, the nearest recorded line shall be played instead. |
| R-TEL-9 | When she speaks while Samjha is speaking on a call, Samjha shall stop within 300 ms, except in the first 800 ms of a line, when a sound is more likely an echo. A sound too short to be speech shall not end the line: the line shall resume. |
| R-TEL-10 | Speech that overlaps Samjha's own line on a call shall not be graded as her answer, unless it goes on after the line has stopped. |
| R-TEL-11 | When she says nothing after a question on a call, Samjha shall ask again without counting it (R-FAIL-2). After three silences in a row it shall say that a person will call, end the call politely and record why. The optional reason after a settled insurance choice follows R-TEL-32. |
| R-TEL-12 | A key press shall never pass a fact. Keys shall only repeat the question, repeat the explanation, or ask for a person. |
| R-TEL-13 | The state of a call shall be saved before each line is spoken. When the audio stream drops while the call is still up, the call shall go on at the same question on a new stream, and nothing she passed shall be asked again. A stream opened for a call whose check is over shall say nothing. |
| R-TEL-15 | Samjha shall place a call only when a person asks for it in the app with a session this server signed, at most three carrier-accepted calls for a session and twenty in a UTC day. A known refusal shall not use that allowance. When the carrier’s response is lost, the worker shall keep the reservation until it can no longer apply. Until numbers come from a lender's loan record it shall ring only the team's demonstration phone; the app neither takes nor shows a number. It shall keep proof of each request before the phone rings: the session, the head of its ledger, the time and the masked number. What a request to the carrier may contain is R-TEL-20. |
| R-TEL-16 | The first line of every call shall say that this is an automated voice and that pressing zero reaches a person, and, while R-REL-4 applies, that the call is a demonstration. She cannot stop that line by speaking, and a call picked up on a new stream does not say it again. Every call is a demonstration check on the seed loan and says nothing about any real loan. |
| R-TEL-17 | When she hangs up, the record shall be sealed as it stands, with the outcome not finished. Nothing shall pass or release on a call that ended early. |
| R-TEL-18 | Without the carrier key the phone layer shall show "key not set" and refuse every webhook, and a simulated call shall run the same call flow and the same engine over the committed clips, so that a call is tested with no keys. When the judge cannot hear at all, a call shall say that a person will come and end, not go quiet. |
| R-TEL-19 | While a call asked for in the app is on, the officer's screen shall show its state and each graded turn as it happens, and shall never be given her number or her words. Only the app, with its own key, may ask the worker for a call or read one. |
| R-TEL-20 | A request to ring a phone shall be built only for an Indian mobile number, from an Indian number. The number shall appear in the request body only, never in an address, and shall be masked wherever it is written down. |
| R-TEL-21 | When two streams in a row are offered for a call and neither opens, Samjha shall have the carrier play the recorded line that a person will come, shall end the call, and shall record the request by the carrier's call id, never by a number. A stream that opens clears the count. |
| R-TEL-22 | A call asked for as a signing check shall, after the six terms, ask who chose the insurance and record her choice by the same engine and the same rules as the app (R-CONSENT-8, R-CONSENT-9, R-CONSENT-10). Its lines shall be the recordings of the server's exact words. The signing notice is not said twice: the call's own first line (R-TEL-16) stands for it. A choice spoken before the whole question has been heard shall not be recorded; the question shall be asked again, and after four answers in a row lost that way the call shall say that a person will come and end. A key at that question repeats the question (R-TEL-12). |
| R-TEL-23 | When she has refused the insurance on a call, a branch person may take it off in the app, once, with the session that asked for that call. The terms shall be revised by the same rule as in the app, never from her words, and the phone shall ring again within the limits of R-TEL-15 and open on the new amount, which she says back. No recorded line that names the amount before the revision shall be played on that call. A call with no refused insurance, or one still speaking its last line, cannot be revised. While that last line plays, the app shall continue showing the call as in progress. Only the current revised request may open a new stream. A ring the carrier does not take, or that nobody answers, leaves the refusal open. When a revised call loses its request link or cannot find its revised terms, including after a worker restart, it shall say nothing and end. |
| R-TEL-24 | When the stage launcher runs, Samjha shall build and start the production app, the phone worker and their tunnels with the current tunnel addresses passed to both processes. A separate command shall verify the app-to-worker connection through the tunnel, shared credentials, carrier, store and remaining call allowance, and report a reason when the stage is not ready. Neither command shall print credentials. |
| R-TEL-25 | When a new inbound call arrives, the worker shall admit at most three live inbound callers and twenty new inbound callers per UTC day. A call shall have six minutes from its first admission, including any reconnection. Refused calls shall say nothing, and reconnections shall use the original admission. |
| R-TEL-26 | When a stream does not start or stops sending audio, or the judge exceeds its deadline, the worker shall end the stalled call and save an unfinished check if it started. A late answer from the judge shall not change an ended check. |
| R-TEL-27 | When grading an audio turn takes longer than the short cue delay, the phone shall play one brief nonverbal cue so the caller hears that the line is still active. The cue shall not be counted as a question, answer or verdict. |
| R-TEL-28 | When a visitor opens the simulated phone call in the demo, the browser shall play the full demonstration with its audio and turn outcomes from the keyless phone flow. It shall label the call as simulated and shall never contact a carrier or release funds. |
| R-TEL-29 | When a caller rings in, Samjha shall play the demonstration loan in the language of the line without asking signing questions or grading the caller. Caller identity and caller number shall never select or unlock a personal loan. |
| R-TEL-30 | When a caller presses zero to ask for a person, the worker shall keep one callback request for that call and make it visible to the officer through the authenticated phone channel. The request shall contain no caller number or transcript. If the worker cannot verify that the request was saved, it shall tell the caller to contact their branch and shall not confirm a callback. |
| R-TEL-31 | When the signing call reaches the insurance-choice question, it shall use a phone-format copy of the approved Sarvam recording for that prompt, preserving the same voice as the other recorded loan terms. |
| R-TEL-32 | When a new outbound signing call runs, the worker shall ask the same what-if, why, why-not, cost and insurance-reason questions as the signing check in the app, using the committed recordings of the exact words in the call’s language (R-FACT-5, R-FACT-6, R-FACT-8 to R-FACT-11). A replay or resumed stream shall keep the open question and case. Once the insurance choice is settled, the shared reducer shall close its optional reason prompt after three completed attempts with no usable reason, including silence, without changing the choice. A second call after the branch removes insurance shall state the revised cost and recheck only the new cash in hand. |
| R-TEL-33 | The phone clip library shall contain exact-text copies of the existing non-private stated-need prompts and the gold and bank demonstration clause prompts in Hindi, Bhojpuri and Maithili. Household-figure prompts shall not be published as phone clips. |
| R-TEL-34 | When a designated test phone answers a private demonstration call for a verified released check, the worker shall ask first whether the caller can speak alone and listen without speakerphone. Only a plain affirmative agreed by the recognisers shall continue to the willingness and no-extra-payment confirmations, then to the synthetic household total. If privacy or a confirmation is unclear or refused, or the total cannot be confirmed, the check shall end with a sealed referral for the non-sales desk. There shall be no repeat call or loan change. The record shall keep no audio, transcript or number. |
| R-TEL-35 | When a call is asked for on a loan, the call shall run that loan's check: the officer's call carries the loan id of the asking session, and a call no request named uses the worker's `TEL_LOAN`, else the seed loan. It shall ask the loan's facts in the order `checkFacts` gives, clauses included, speaking each clause line from its recorded phone clip when one exists. A loan id the worker does not know shall end the call without a word, never fall back to another loan. A call that passes every fact in order leaves a record that the release rule accepts. |

## Store

| ID | Requirement |
|---|---|
| R-STORE-1 | With no store key set, Samjha shall keep what outlives a request in memory, and shall never fail at startup for want of a store. |
| R-STORE-2 | A value written with a time to live shall be gone when it ends. A key shall be creatable only once when the caller asks, so that a session releases once and a ticket is used once. |
| R-STORE-3 | When shared Redis credentials are configured, the server and phone worker shall use the same Redis store. When neither credential is set, each process shall use memory. The setup screen and stage readiness shall identify the backend. |
| R-STORE-4 | When the selected store cannot complete an action, or a Redis credential is missing, Samjha shall refuse the action with a named store error. It shall never switch to memory after Redis is selected. |
| R-STORE-5 | When the in-memory store reaches capacity, it shall keep non-expiring release claims and refuse new ones if their reserved capacity is full. A claim shall never disappear in a running process because unrelated state was written. |

## Compliance view

| ID | Requirement |
|---|---|
| R-COMP-2 | When a juror edits a word in a copy of a stored turn, the view shall show whether the seal verifies and identify the first changed turn. The original record shall stay unchanged. |
| R-COMP-6 | When compliance opens the view, the median elapsed time per check shall be shown by branch and product, calculated from the server-stamped start and end times. |
| R-COMP-7 | When compliance opens the view, it shall show sealed demo checks grouped by branch and product with outcomes, add-ons not chosen and coaching flags. Checks for the illustrative gold and bank loans shall be labelled by their own product, including their server-issued revisions. The latest completed check shall appear. Seeded examples shall be labelled and counted separately, and no count shall name an officer. |

## Demonstration complaints

| ID | Requirement |
|---|---|
| R-HELP-21 | When a borrower reports an extra charge during a completed demonstration check, Samjha shall read back the agreed amount and ask for confirmation. Only a clear yes shall file the case. Filing shall return its reference, the grievance desk and a due date 30 calendar days after filing. A retry shall return the same case. |
| R-HELP-22 | When a complaint is filed, its safe summary shall be sealed as an addendum linked to the verified check. The original check shall stay intact. The system shall route by desk and never send the case to the person named. The addendum shall keep no raw audio, free-form transcript, staff name or phone number. |

## Demonstration lender review

| ID | Requirement |
|---|---|
| R-LOAD-15 | When a named operator reviews an illustrative sanction-letter photo, the lender demo shall show the extracted candidate figures beside the photo. Paid photo extraction shall require the dedicated officer code on a configured local stage. The prefilled sample shall remain available without keys. A server-side arithmetic check and explicit named confirmation shall be required to save a reviewed draft. A reviewed draft shall not open a signing check or change an existing payout account. |
| R-LOAD-16 | A lender clause shall be spoken only when compliance has approved that exact wording: each approval names a version, the approver and a hash of the clause's lines. A clause with no approval, or whose wording no longer matches its approval, shall be left out of the check, and the loan shall not be releasable while such a clause is held back. |
| R-LOAD-17 | The loan's payout account shall be bound into the signed session when the check starts and shown only masked. Release shall refuse when the lender's current payout account, or the account named in the release request, differs from the bound one. |
| R-LOAD-18 | At release the signed terms shall be compared again with the lender's terms: the figures of a named, confirmed sanction-letter review when one is given, otherwise the lender's loan. When any figure differs, release shall refuse and name the changed figures. |

## Demonstration follow-ups

| ID | Requirement |
|---|---|
| R-HELP-23 | When an authorized demonstration grievance operator records a decision on a confirmed case, the decision shall be selected from approved outcomes and sealed against that case and its original check. The officer can request its phone notification only for the team's designated test phone. |
| R-PAY-6 | When an authorized demonstration operator starts a manual check-back on a completed check, Samjha shall bind it to that check, ask whether the illustrative loan was taken and whether any selected add-on was chosen, and seal only the reported yes, no or unclear answers. A retry shall not duplicate the result. |

## Checked by hand

No automated test can exercise these; they are checked on the running app and listed here so the traceability gate knows.

R-VOICE-1, R-VOICE-4, R-VOICE-7, R-VOICE-8, R-FAIL-9, R-FAIL-15, R-RUN-1, R-RUN-3.

On 13 December 2026 the team tested R-TEL-6, R-TEL-7, R-TEL-9, R-TEL-10 and R-TEL-13 on a real Hindi stage call. A deliberate carrier stream cut reattached at the same question. The earlier inbound check and the outbound check each passed the six terms. Continuing speech after an interruption could pass. The listen-only inbound demo, refreshed signing clips and decision announcements have only simulated carrier evidence. Passed turns took about 2.1 to 4.6 seconds from grading start to verdict on the worker's audio clock. The live signing choice heard by the tester stayed pending, so the revised call and the keypad outcomes are still unverified. See [phone rehearsal notes](../src/telephony/AGENTS.md#seen-on-real-calls).

## Not in Round 2

Login, payments, real disbursement, admin dashboard. Speaker diarization, an acoustic-model witness and a calibrated error bound (see Pramaan), streaming recognition, replay protection across instances. The rest of the full product is specified under "Planned" below; `docs/product.md` describes it end to end.

## Planned (not built)

The full product beyond Round 2, in testable form. Planned IDs use the `P-` prefix, so the traceability gate does not count them as built. When one is built, it is renamed to an `R-` ID in the right section above and gets a test, an eval case or a manual check. Order of work: `specs/tasks.md`. Where each one attaches to the code: `specs/design.md`, "Planned components".

### Lender products

| ID | Requirement |
|---|---|
| P-LOAD-1 | A lender shall load each loan product as data: its Key Facts, its clauses and its add-ons. The check shall read the product from that data, never from code. |
| P-LOAD-2 | Every product shall include the six facts of R-VOICE-3. They are Samjha's floor, drawn from RBI's Key Facts Statement. A lender shall not be able to remove or reword them below that floor. |
| P-LOAD-3 | A model may draft a teach-back line and an open question for each clause. No drafted line shall be spoken until compliance has approved it for that product. |
| P-LOAD-4 | Approved clause questions shall be graded by the same server-side path as the six facts. A clause with a figure shall use the deterministic parser (R-GRADE-1..3). |
| P-LOAD-5 | Each approved set shall be versioned. The record of a check shall name the product version it used. |
| P-LOAD-6 | Where the lender's loan system is connected, Samjha shall pull each product's terms and each borrower's sanctioned loan from it. Staff shall pick a borrower and a loan. They shall not type or edit a figure. |
| P-LOAD-7 | Where no system is connected, the lender shall load a loan from its Key Facts Statement or sanction letter, as a file or a photo of the paper. Samjha shall read the figures out of it, and a named person at the lender shall confirm them before any check uses them. |
| P-LOAD-8 | Where there is no lender (a moneylender, a loan between group members), the terms shall be the ones she or the group speaks. Samjha shall say them back and state the cost in rupees. The record shall be marked unverified and shall never be releasable. |
| P-LOAD-9 | The record of a check shall name where its terms came from: lender system, document, photo, or spoken. |
| P-LOAD-10 | Loaded figures shall be tested before a check starts: all six floor facts are present, and the sums agree (R-FACT-4). On a failure the check shall end as could not run, with the reason shown to the lender and not to her. |
| P-LOAD-11 | When a loaded loan holds a clause with no approved line, that clause shall not be spoken. When its kind is one that must be asked (P-FACT-2), the loan shall not be releasable until the line is approved. |
| P-LOAD-12 | At release, the lender's terms shall be compared with the terms she said back. When any figure differs, the release shall stay locked and only the changed facts shall be asked again (P-OUT-2). |
| P-LOAD-13 | Before a meeting, the phone shall fetch the terms and approved lines for that day's loans, so a lost connection does not stop the check (R-OFF-1). A loan that was never fetched shall end as could not run. |
| P-LOAD-14 | Her other loans shall come from the lender's own records and the credit report it already holds. A loan she names that is not there shall be recorded as her statement. A loan she disputes shall follow P-OUT-4. |

### Any loan as typed facts

| ID | Requirement |
|---|---|
| P-FACT-1 | Every clause of a product shall carry one of nine kinds: amount, schedule, cost in rupees, if-then, choice, others who owe, what she can lose, what can change later, her rights. The kind alone shall decide how the fact is spoken, asked and graded. No check logic shall name a loan type. |
| P-FACT-2 | A check shall be built from the six-fact floor (P-LOAD-2), the product's approved clauses, and the clauses her case triggers (an add-on, a guarantor, a top-up). It shall ask back at most ten facts across all its moments. At a group meeting the signing check is shorter still (P-MODE-8). Every other approved clause shall be answerable when she asks. |
| P-FACT-3 | Every figure in a check shall come from the lender's loan system. A scanned or photographed document may supply clause text for drafting, never a figure. |
| R-FACT-5 | Samjha shall state the cost of the loan in rupees (total repayment less cash in hand) and she shall say it back. It shall not ask her to say a percentage rate. |
| R-FACT-6 | An if-then fact shall be asked as a case to work out ("you miss two weeks, how much penalty is that in all?"), not as a line to repeat. The case shall have one right answer from the terms as written. An answer with a figure shall be graded by the deterministic parser. |
| P-FACT-7 | When she describes a loan herself (a moneylender, a chit, a pawned item), Samjha shall say back its cost in rupees from her own figures and say that the answer is unverified. Such a session shall never produce a release or a lender's record. |
| R-FACT-8 | The signing check shall test understanding and not only recall. Besides the six figures it shall ask at least one question of each sort: **what if** (a case to work out), **why** (the reason behind a figure) and **why not** (a wrong demand she should refuse, and her reason). These belong to the six facts and add none to the count of P-FACT-2. The what-if question may stand in for the question on the fact it tests. |
| R-FACT-9 | Samjha shall not speak the answer to a R-FACT-8 question in the line just before it. Repeating Samjha's earlier line, or the right figure with no reason when the question is why, shall not count as an answer to it. |
| R-FACT-10 | When her answer shows a known misunderstanding (she names the full loan as cash in hand, works a missed week's penalty as the whole of it, or would pay a demand above the penalty), Samjha shall speak to that misunderstanding with an everyday example, and shall then ask about a different case, not the same question again. |
| P-FACT-12 | The same answer to a misunderstanding (R-FACT-10) when she takes a weekly instalment as monthly, or says her family must still pay after her death. |
| R-FACT-11 | A what-if answer with a figure shall be graded as the fact it tests, and its misses shall count as any miss does. A why or why-not answer that is still not clear after two explanations shall be recorded as "reason not shown" and passed to a person who does not sell. It shall not fail her or lock the loan on its own. |
| R-FACT-13 | A seeded loan shall be data only: its figures, its cadence (weekly or monthly, with the due weekday or date) and its clauses beyond the floor, each with a kind, its lines in every language and the words that show each concept. The same check code shall speak, ask, grade and answer questions for every loan, and a test shall fail if check logic names a kind of loan (first step of P-FACT-1). |
| R-FACT-14 | Every check shall ask the six-fact floor first, then the loan's clauses in order, and shall ask no more than ten facts. A loan whose check would ask more shall not start. A loan with no clauses shall be checked exactly as the six-fact check (first step of P-FACT-2). |

### Need and purpose

| ID | Requirement |
|---|---|
| P-NEED-1 | Before sanction, with no identity check, Samjha shall ask four open questions: what the loan is for, how much she needs, who will use the money, and who will repay it. Her answers shall be kept in her words. |
| P-NEED-3 | In the private check (P-CALL-2, P-CALL-5), Samjha shall state the total her household will pay per period across all active loans, this one included, from a figure the lender supplies, and she shall say it back. Samjha shall never say whether she can afford the loan. This figure shall never be spoken on a loudspeaker (P-PRIV-2). |
| P-NEED-6 | When the purpose she states (P-NEED-1) is to repay another loan, the record shall say so in her words. With the household total (P-NEED-3), Samjha shall state the number of lenders her household owes, from a figure the lender supplies. Neither shall block the loan on its own. |

### Outcomes

| ID | Requirement |
|---|---|
| P-OUT-1 | A check shall end in exactly one of six outcomes: passed, changed, declined, not yet understood, voided, could not run. Only passed shall be releasable. |
| P-OUT-2 | When she asks for a lower amount or refuses an add-on, the check shall end as changed. After the lender re-issues the terms, a fresh session shall ask only the facts whose figures changed, and shall keep her passes on the rest. |
| P-OUT-3 | When she declines the loan, the session shall close with no charge to her. The officer and the record shall see only that she declined. |
| P-OUT-4 | When she says a fact differs from what she was told ("they said no fee"), or that a figure about her is wrong (a closed loan still counted in the household total), the check shall pause and compliance shall see the mismatch. It shall not count as a failure. |
| P-OUT-5 | When the approved set cannot answer her question and she says the answer matters to her decision, the session shall not be releasable until a person at the lender has answered and she has said the answer back. |
| P-OUT-6 | When no supported language fits her, or she has a hearing or speech impairment, the check shall end as could not run. A person who does not sell shall explain the loan, and the record shall be marked lower assurance. A missing network shall not end a check (R-OFF-1). |
| P-OUT-7 | She shall be able to stop at any point. Within seven days the session shall resume at the same fact with its passes intact. |
| P-OUT-8 | When the lender turns the loan down after P-NEED-1, no check shall run. Her line shall tell her the decision is the lender's and that she may ask the branch for the reason. |

### Check modes

| ID | Requirement |
|---|---|
| P-MODE-1 | Where the lender marks a loan urgent, the check at signing shall ask the six-fact floor only. The remaining facts shall be asked in the private check (P-CALL-2, P-CALL-5) inside the three-day free exit. |
| P-MODE-2 | For a borrower taking the same product again, the check shall ask only the facts that changed, the add-on consent and the household total. The server shall pick a share of such borrowers for a full check, and the officer shall not know which in advance. |
| P-MODE-3 | At a group meeting, the facts that are the same for every borrower may be spoken once to the group. Each borrower shall still answer for her own figures alone. |
| P-MODE-4 | Each other person who owes on the loan (a guarantor, a co-borrower) shall pass a short check of what they owe and when, graded like any other fact. |
| P-MODE-5 | The instalment shall match exactly. A total of ₹10,000 or more shall pass when she gives it rounded to the nearest thousand, with or without a hedge. This amends R-GRADE-3 when built. |
| P-MODE-6 | When the lender changes her loan (a top-up, a renewal, a restructure), the change shall not take effect until she has passed a check of the changed facts. |
| P-MODE-7 | The wording of each question shall be drawn per session from approved variants, so a rehearsed answer to one wording does not answer another. |
| P-MODE-8 | At a group meeting, the check at signing shall hold only the recording notice, the six-fact floor with its three understanding questions (R-FACT-8), the add-on consent, and the amount question of R-NEED-2. It shall be built to finish in five minutes of the meeting. Every other fact shall be asked before signing (P-NEED-1) or in the private check. |

### Privacy at the meeting

| ID | Requirement |
|---|---|
| P-PRIV-1 | At a group meeting she shall hear Samjha and answer through a wired headset, a few steps away from the group and the officer. Samjha's side of the check shall not be played on the loudspeaker. |
| P-PRIV-2 | What the loan is for, who will use the money, the household total and the add-on consent shall be asked only through the headset or in the private check. When there is no headset, they shall move to the private check. |

### No signal

| ID | Requirement |
|---|---|
| R-OFF-1 | With no network, a recorded check started with signal shall keep going: the phone plays the approved pre-recorded question for each remaining fact from its cache and holds her answers on the device. The live voice model shall not be needed. |
| R-OFF-2 | Answers held offline shall be sent in order to `/api/turn`, the same server path as any answer, when the network returns, and graded there. Until then the loan shall not be releasable and the screen shall say the answers are not checked yet. |
| P-OFF-3 | A fact not passed offline shall be asked again in a live check or the private check. An offline miss shall not count towards the three misses of R-FAIL-6, because nothing could be explained again in the moment. |
| R-OFF-4 | Answers held on the device shall be encrypted with AES-GCM under a key made on the device that cannot be read out of the browser, and each shall be deleted once the server has graded it. |
| R-OFF-5 | An answer held offline and graded on reconnect shall carry a device-reported held time in the signed session, and the sealed record and compliance view shall flag the check with each such fact, when the phone says it was held and when the server graded it. The flag shall never by itself block or allow release, and a missing or malformed held time shall be kept as unknown, never clear anything. |

### Borrower selection

| ID | Requirement |
|---|---|
| P-PICK-1 | The officer shall pick a product and a borrower. The borrower profile shall hold only her name, language, active loans with this lender, and the total of her existing instalments as the lender supplies it. A new borrower needs only her name and language. |

### Add-on consent

| ID | Requirement |
|---|---|
| P-CONSENT-1 | For each add-on in the product, Samjha shall first have her say back what it is, graded like the insurance fact (R-GRADE-6). It shall then ask her, with an open question that cannot be answered with yes or no, whether she chose it. |
| P-CONSENT-2 | An add-on shall be recorded as chosen only when she says, in her own words, that she wanted it. A bare "haan" shall not count (R-GRADE-7). |
| P-CONSENT-3 | When she says she did not choose an add-on, or does not know what it is after three tries, that add-on shall be marked not chosen and shall not be released with the loan. The loan shall wait until the branch removes the add-on or she chooses it in a fresh session. |
| P-CONSENT-4 | A prompted consent answer shall be voided and flagged as in R-FAIL-4. |
| P-CONSENT-5 | Consent results shall reach compliance aggregated by branch and product. No consent report shall name an individual officer. |
| P-CONSENT-6 | When the price of an add-on is deducted from her loan, the consent question shall name the rupees deducted, and her answer shall be recorded against that figure. |
| P-CONSENT-7 | When the lender marks an add-on as required for the loan, Samjha shall say that it is required and that she may buy it from any provider. The add-on shall be recorded as required, never as chosen, and compliance shall see required add-ons counted apart from chosen ones. |

### Identity and liveness

| ID | Requirement |
|---|---|
| P-ID-1 | Before any camera use, Samjha shall tell her in her language that the camera is on and why, and shall let her refuse. When she refuses, the check shall fall back to the lender's fingerprint e-KYC and shall continue. |
| P-ID-2 | At moments the server picks, the server shall match her face to the KYC photo the lender holds. The browser shall not choose those moments. |
| P-ID-3 | For each graded answer, the server shall check that her lips moved while the answer clip was spoken. |
| P-ID-4 | Once per session she shall repeat a phrase the server picks at random, so a recording cannot pass. |
| P-ID-5 | The officer's face and voice shall be enrolled. When either matches during her answer, the attempt shall be voided and flagged as in R-FAIL-4. |
| P-ID-6 | A failed or uncertain identity check shall send the session to branch review. It shall never block or fail the loan on its own. |
| P-ID-7 | Camera frames shall be kept only as match results and hashes in the record, not as images, unless the lender's video KYC policy requires the images. |
| P-ID-8 | Samjha shall never perform the identity check itself. The photo reference shall come from the lender's own check. A borrower with no reference shall be able to complete P-NEED-1 and hear the loan explained, and shall not be releasable until the lender supplies one. |
| P-ID-9 | One voice shall answer throughout a check. When the speaker of an answer differs from the speaker of her earlier answers, the attempt shall be voided and flagged as in R-FAIL-4. The comparison shall run inside the session, and nothing derived from her voice shall be kept after it ends (P-SAFE-4). |
| P-ID-10 | When there is no camera, or she refuses it or keeps her face covered, the check shall tie her number to the session by a missed call from her phone, the private call (P-CALL-2) shall become mandatory before release, and the record shall name this identity case. |
| P-ID-11 | A check she runs alone on her own phone shall require a liveness check and the random phrase (P-ID-4), and shall not be releasable until a person who does not sell has spoken to her. |
| P-ID-12 | The helpline shall know her by her registered number and one question from her own record. It shall not match her voice against a stored sample. When the number and the answer do not agree, it shall answer nothing about her loan and shall book a callback from a person. A case that could move money or change her loan shall always be confirmed by a person who calls her back. |
| P-ID-13 | The camera shall be the main proof that the borrower herself is speaking. A face comparison shall run only under the lender's own identity rules: against the photo the lender holds, as a video identity check does, or as Aadhaar face authentication through the lender's own licence. Samjha shall run no face comparison outside those. |
| P-ID-14 | When the camera is on in a check run on the officer's phone, the server shall run one liveness check on her face before the first graded answer and shall read the result itself. A failed or abandoned liveness check shall go to branch review as in P-ID-6. |
| R-ID-15 | Before the camera starts, Samjha shall tell her in her language that the camera is about to turn on, why, and that no picture leaves the phone, and shall let her refuse. When she refuses, or the phone has no camera or the face model does not load, the identity step shall end with that case named and the six-term check shall continue unchanged. (ADR 0012) |
| R-ID-16 | The server shall draw the liveness challenge: which way she turns her head and when she opens her mouth. The challenge shall be signed and shall expire, so the browser can neither choose nor replay it. |
| R-ID-17 | The phone shall measure head turn and mouth opening on the device and send only those numbers for the moments the challenge named. The server shall reject any other field and any body large enough to hold a picture, and shall judge the numbers itself. |
| R-ID-18 | A doubtful, failed, refused or camera-less identity result shall go to a person. It shall never block or fail the loan on its own. Every identity result shall state that her face was not matched to any photo. |

### Payout and check-back

| ID | Requirement |
|---|---|
| P-PAY-1 | The release shall name a payout account verified in her name. The officer shall not be able to change it during or after the check. |
| P-PAY-2 | Within 30 days of disbursal, a team that does not sell shall reach her on her own number. That team shall confirm she took the loan and chose each add-on, and the result shall be added to the record. |

### Voice receipt and private call

| ID | Requirement |
|---|---|
| P-CALL-1 | After the check, she shall have a number to call that speaks her own loan back to her: cash in hand, instalment and day, what is left, and what she chose. A borrower with no phone shall be given the number on a paper card. |
| P-CALL-2 | Inside the three-day free exit (P-CALL-7), Samjha shall call her own number. It shall first ask whether she can talk alone, and shall call again later when she cannot. The call shall be placed from the lender's 1600-series number, or over WhatsApp only when she has granted call permission there. |
| P-CALL-3 | On that call Samjha shall ask whether she still wants the loan, whether she wants less, and whether anyone asked her for money. After payout it shall ask whether the stated cash reached her. |
| P-CALL-4 | Any answer other than a plain confirmation shall go to the lender's team that does not sell, as a signed entry in her record. Samjha shall change nothing itself. |
| P-CALL-5 | When she has no phone, or the number on file is one she cannot use alone, a person from the team that does not sell shall ask the same questions in person, away from the group and the officer, and the answers shall be added to the record. |
| R-CALL-10 | The take-home number shall first say it is an AI and not a person, and offer a human by pressing 0 or saying so. When she asks for a person at any turn, it shall book a callback. Every line it speaks shall pass the forbidden-speech guard. |
| R-CALL-11 | Before speaking her loan, the take-home number shall ask her weekly instalment. Only when every reading names her recorded instalment shall it go on. A different amount shall get no loan detail and a callback from a person. |
| R-CALL-12 | After she is known, the take-home number shall read back cash in hand, instalment and day, number of instalments, total repayment and whether she chose insurance, then offer sample questions answered only from her record, until she says she is done. |
| R-CALL-13 | After release, the result screen shall show the take-home number with a tel: link, hidden when no number is configured. |
| R-CALL-14 | An inbound call with speech configured shall run the take-home conversation: AI notice, instalment check, readback, offered questions, answers from askRecord only, person/key 0 books callback. |
| P-CALL-6 | At signing, Samjha shall ask her in speech whether it may call her, name each kind of call it may start (P-HELP-15), and record her answer. She shall be able to withdraw that permission on her line at any time. Without it, P-CALL-5 applies. |
| P-CALL-7 | A lender using Samjha shall let her return the loan within three days of payout at no cost. Samjha shall tell her this at signing, and the private check shall happen inside those three days. |

### Phone channel

| ID | Requirement |
|---|---|
| P-TEL-14 | Before the callback of R-TEL-21, the call shall fall back to playing each line and recording each answer, graded by the same engine. Carrier recording stays off until the recording's address is private. |

### Helpline

| ID | Requirement |
|---|---|
| P-HELP-1 | She shall be able to reach Ask Samjha by a phone call or a WhatsApp call, as well as in the app, and it shall answer under R-ASK-1..4. |
| P-HELP-2 | At the start of each call, Samjha shall say it is an AI and shall offer a human. When she asks for a person, it shall book a callback. |
| P-HELP-3 | When she asks, Samjha shall file a complaint with the lender's grievance desk and give her a reference number and the date by which a decision is due, 30 days from filing. |
| P-HELP-4 | Samjha shall take a report of harassment by a recovery agent, and shall route it to the lender's recovery-grievance desk. |
| P-HELP-5 | When she names or describes an agent, Samjha shall tell her whether that agent is authorised by her lender, from the lender's own list only. |
| P-HELP-6 | After a borrower's death, Samjha shall start an insurance claim for her family and tell them what documents the insurer needs. |
| P-HELP-7 | When she says she cannot repay, Samjha shall flag repayment difficulty to the lender. It shall not offer, change or promise any repayment term. |
| P-HELP-8 | Every helpline action shall be a signed, hash-chained entry in her record, like R-REC-1. A person at the lender shall decide every outcome. |
| P-HELP-9 | Samjha shall never ask for money, a PIN or an OTP. It shall never change her loan, and it shall never call her about repayment. |
| P-HELP-10 | When she says what she paid and to whom, Samjha shall tell her whether that payment is in the lender's ledger. A payment that is missing shall be filed as a case (P-HELP-8). |
| P-HELP-11 | When she asks what it costs to close the loan today, Samjha shall give the lender's own figure. No model shall compute it. |
| P-HELP-12 | When the loan closes, her line shall tell her that nothing more is owed and that anything she pledged has been returned. An offer of a new loan shall start at P-NEED-1. |
| P-HELP-13 | At signing she shall be able to name a nominee, who hears the insurance fact. A call from the nominee's number shall be able to start a claim under P-HELP-6. |
| P-HELP-14 | Each case shall be sent to the desk its kind names: a question the record cannot answer to the branch manager, a complaint to the grievance desk, harassment to the recovery-grievance desk, a claim to the insurance desk, repayment difficulty to the person the lender names for it. A case shall never be sent to the person it is about. |
| P-HELP-15 | Samjha shall start a contact with her only for these: the private call (P-CALL-2), a check of changed facts (P-MODE-6), news of a case she opened, and the closure message (P-HELP-12). It shall start no other contact, and none about repayment or a new product. |
| P-HELP-16 | When a person at the lender decides a case, Samjha shall tell her the decision in her language. When the due date passes with no decision, it shall tell her so, give her the reference number again, and say that she may now go to RBI's Ombudsman. |
| P-HELP-17 | Three days before a case's due date, Samjha shall remind the desk that holds it. The reminder and any reply shall be entries in her record. |
| P-HELP-18 | When she speaks of harming herself or of being in danger, Samjha shall stop the step it is on, say a fixed approved line that gives a crisis line the lender has approved, and hand the call to a person. The entry shall go to the team that does not sell and shall never be shown to recovery staff. |
| P-HELP-19 | When she reports a threat (to block her Aadhaar or a scheme benefit, to take land or goods) or a demand for money before a loan or outside her loan's terms, Samjha shall answer only with a line the lender's compliance has approved, and shall file the report under P-HELP-4 or P-HELP-3. |
| P-HELP-20 | The closure message (P-HELP-12) shall give a closure reference and date from the lender's system. She shall be able to hear both again on her line. |

### Her questions

Planned additions to Ask Samjha (R-ASK-1..4), numbered on from it.

| ID | Requirement |
|---|---|
| P-ASK-5 | She shall be able to ask a question at any point, in the check or on her line. A model may choose which approved line or record field answers it. No model shall write the answer or any figure in it. |
| P-ASK-6 | When she asks whether she must take one thing to get another ("do I need the insurance to get the loan?"), Samjha shall answer from the product's own data on what is required. |
| P-ASK-7 | When she asks whether another loan would suit her better, Samjha shall not recommend. It shall say back the need she stated (P-NEED-1), say that a smaller amount is possible, and, where the lender has loaded other products, state the cost in rupees of each for her stated amount. |
| P-ASK-8 | When she asks whether her loan has been waived or forgiven, Samjha shall state her balance and any waiver recorded in the lender's ledger, and nothing else. It shall give no view on a campaign, a promise or a rumour. |

### Limits on the record

| ID | Requirement |
|---|---|
| P-SAFE-1 | Every record shall state which facts it covers, and that it waives none of her rights and does not show that she could afford the loan. |
| P-SAFE-2 | She shall hold her own copy of the record, reachable through P-CALL-1. |
| P-SAFE-3 | No record, recording or match result shall be made available for collections, marketing or credit scoring. |
| P-SAFE-4 | Samjha shall keep no voice print or face template of a borrower. A face is compared with the photo the lender holds under its own identity rules, and only the result and a hash are kept (P-ID-7). |
| P-SAFE-5 | For a real borrower, her audio, camera frames, transcripts and record shall be processed and stored on servers in India. A provider that cannot do this shall be used only for sessions marked as a demonstration (R-REL-4). |
| P-SAFE-6 | Before any recording, Samjha shall tell her in speech what is recorded, why, who can hear it and how long it is kept, and shall take her spoken yes. A no shall end the check as could not run (P-OUT-6). |
| P-SAFE-7 | She shall be able to withdraw her consent by voice on her line. Samjha shall then stop all further processing and tell her what the lender is still required by law to keep. |
| P-SAFE-8 | Recordings shall be kept no longer than the lender's record-keeping rule requires. The record shall state that period. |
| P-SAFE-9 | Every check that is started shall be numbered in order for that borrower and loan, whatever its outcome. No started check shall be deletable. The record of a passed check shall state how many checks came before it. |

### Compliance view

| ID | Requirement |
|---|---|
| P-COMP-1 | Compliance shall see, by branch and product: checks passed, sent to review, coaching flags, identity failures and add-ons not chosen. Each figure shall come from the sealed records. |
| P-COMP-3 | The view shall mark a branch where the pass rate, or the wording of consent answers, is close to identical across borrowers. |
| P-COMP-4 | The view shall show, by branch and product, how many checks ended in each of the six outcomes (P-OUT-1) and which facts were missed most often. |
| P-COMP-5 | The view shall show, by branch, how many checks each released loan took, and shall mark any gap in the numbering of P-SAFE-9. |
