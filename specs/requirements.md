# Samjha requirements (v2, voice agent)

Samjha releases a microfinance loan only after the borrower says its terms back aloud, in her own words.
v2 is a live voice agent: an open conversation she can interrupt, with every figure checked outside the model that speaks.
Requirements use EARS phrasing. Every test and eval case cites one of these IDs, and `src/specs.test.ts` fails the build when a cited ID does not exist here or a requirement has no test, eval or listed manual check.
IDs from v1 keep their meaning; v2 adds R-VOICE-7..9, R-GUARD-* (R-GUARD-8 is the server's watch on the call), R-FAIL-8..11 and R-REL-4.

This is a Round 2 prototype: one core flow, end to end, and the question she can ask afterwards (R-ASK-*). Items under "Not in Round 2" are deliberately not built. "Planned" specifies the rest of the full product (`docs/product.md`) with `P-` IDs that are not yet built.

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

## Grading

| ID | Requirement |
|---|---|
| R-GRADE-1 | The number parser shall read Hindi, Bhojpuri and Maithili number words (including sau, hazaar, saadhe, dedh, sawa, paune, chhav, sattari), Devanagari digits, English number words and numerals, in Devanagari or Latin script. |
| R-GRADE-2 | A numeric fact shall pass only when the deterministic check and the meaning check both pass and the meaning confidence is at least 0.7. |
| R-GRADE-3 | Amounts shall match exactly, or within ±1% when she hedges ("lagbhag", "kareeb"). Week counts shall match exactly. |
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
| R-FAIL-3 | When confidence is below 0.7 but a number was heard, Samjha shall read her number back. "Haan" confirms only her own number; a new number replaces it; a bare "nahi" counts as a failure. |
| R-FAIL-4 | When a second speaker says a number or prompts her ("bolo", "bol do"), the attempt shall be voided and not counted, Samjha shall say that only she should speak, and a coaching flag shall be logged that the officer cannot clear. |
| R-FAIL-5 | When she asks a question mid-flow, Samjha shall answer from the loan record and return to the same fact. |
| R-FAIL-6 | After three counted failures on one fact, Samjha shall stop kindly, the officer shall see "Needs branch review" with the reason, and the loan shall stay locked. |
| R-FAIL-7 | A fact shall never pass without a server-side grade. |
| R-FAIL-8 | After a voided attempt, Samjha shall take the rest of that fact on hold-to-talk and return to open listening on the next fact. |
| R-FAIL-9 | When the live voice drops, the session shall resume at the same fact with its passes intact. |
| R-FAIL-10 | When the meaning check or the re-explanation does not answer in time, Samjha shall carry on with the rule-based one. An answer the rule-based check cannot pass shall then be asked again, not counted as a failure. |
| R-FAIL-11 | When a check reaches 100 turns in the record without finishing, Samjha shall stop kindly, the officer shall see "Needs branch review", and the loan shall stay locked. |

## Ask Samjha

After the check, the same voice answers her questions about her loan.

| ID | Requirement |
|---|---|
| R-ASK-1 | When she asks about her loan, by voice or typed by the officer, Samjha shall answer in her language from her own loan record only; no model shall write the answer. |
| R-ASK-2 | When her question names a charge or amount that is not in her loan record, Samjha shall say it is not owed and state what she does owe (her instalment and the late penalty). |
| R-ASK-3 | When the record cannot answer her question, Samjha shall tell her to ask the branch. |
| R-ASK-4 | Asking shall change nothing: no fact, no ledger entry and no session token. When two recognisers hear different amounts in her question, Samjha shall ask her to say it again. |

## Record and release

| ID | Requirement |
|---|---|
| R-REC-1 | Every turn shall be logged as {seq, ts, speaker, lang, factId, textOrig, textEn, verdict, prevHash, hash}, chained by SHA-256. |
| R-REC-2 | The ledger shall be verifiable: changing, removing or reordering any turn shall be detected. |
| R-REL-1 | "Release loan" shall stay disabled until six of six facts have passed. |
| R-REL-2 | The release endpoint shall refuse any session whose signature or ledger does not verify, or that has fewer than six passes, whatever the client sends. |
| R-REL-3 | A session under branch review shall never be releasable. |
| R-REL-4 | A session in which any answer was not her recorded voice (a sample or typed text) shall be released only as a demonstration, and the release response and ledger shall say so. |

## Running without keys

| ID | Requirement |
|---|---|
| R-RUN-1 | `docker compose up` shall start the app on port 3000 and show the main screen with no `.env` file and no API keys. |
| R-RUN-2 | Without keys, the full teach-back flow shall still complete as a recorded conversation: committed audio for both sides, with the guard and grader computed on every turn. |
| R-RUN-3 | Each provider layer shall show "key not set" when it is running on its keyless fallback. |
| R-RUN-4 | API keys shall be read on the server only and shall never reach the browser; the server shall exchange the WebRTC offer itself. |

## Checked by hand

No automated test can exercise these; they are checked on the running app and listed here so the traceability gate knows.

R-VOICE-1, R-VOICE-4, R-VOICE-7, R-VOICE-8, R-FAIL-9, R-RUN-1, R-RUN-3.

## Not in Round 2

Login, payments, real disbursement, admin dashboard. Speaker diarization, an acoustic-model witness and a calibrated error bound (see Pramaan), streaming recognition, replay protection across instances. The rest of the full product is specified under "Planned" below; `docs/product.md` describes it end to end.

## Planned (not built)

The full product beyond Round 2, in testable form. Planned IDs use the `P-` prefix, so the traceability gate does not count them as built. When one is built, it is renamed to an `R-` ID in the right section above and gets a test, an eval case or a manual check. Order of work: `specs/tasks.md`. Where each one attaches to the code: `specs/design.md`, "Planned components".

### Lender products

| ID | Requirement |
|---|---|
| P-LOAD-1 | A lender shall load each loan product as data: its Key Facts, its clauses and its add-ons. The check shall read the product from that data, never from code. |
| P-LOAD-2 | Every product shall include the six Key Facts of R-VOICE-3. A lender shall not be able to remove or reword them below that floor. |
| P-LOAD-3 | A model may draft a teach-back line and an open question for each clause. No drafted line shall be spoken until compliance has approved it for that product. |
| P-LOAD-4 | Approved clause questions shall be graded by the same server-side path as the six facts. A clause with a figure shall use the deterministic parser (R-GRADE-1..3). |
| P-LOAD-5 | Each approved set shall be versioned. The record of a check shall name the product version it used. |

### Borrower selection

| ID | Requirement |
|---|---|
| P-PICK-1 | The officer shall pick a product and a borrower. The borrower profile shall hold only her name, language and active loans with this lender. A new borrower needs only her name and language. |

### Add-on consent

| ID | Requirement |
|---|---|
| P-CONSENT-1 | For each add-on in the product, Samjha shall first have her say back what it is, graded like the insurance fact (R-GRADE-6). It shall then ask her, with an open question that cannot be answered with yes or no, whether she chose it. |
| P-CONSENT-2 | An add-on shall be recorded as chosen only when she says, in her own words, that she wanted it. A bare "haan" shall not count (R-GRADE-7). |
| P-CONSENT-3 | When she says she did not choose an add-on, or does not know what it is after three tries, that add-on shall be marked not chosen and shall not be released with the loan. The loan shall wait until the branch removes the add-on or she chooses it in a fresh session. |
| P-CONSENT-4 | A prompted consent answer shall be voided and flagged as in R-FAIL-4. |
| P-CONSENT-5 | Consent results shall reach compliance aggregated by branch and product. No consent report shall name an individual officer. |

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

### Payout and check-back

| ID | Requirement |
|---|---|
| P-PAY-1 | The release shall name a payout account verified in her name. The officer shall not be able to change it during or after the check. |
| P-PAY-2 | Within 30 days of disbursal, a team that does not sell shall reach her on her own number. That team shall confirm she took the loan and chose each add-on, and the result shall be added to the record. |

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

### Compliance view

| ID | Requirement |
|---|---|
| P-COMP-1 | Compliance shall see, by branch and product: checks passed, sent to review, coaching flags, identity failures and add-ons not chosen. Each figure shall come from the sealed records. |
| P-COMP-2 | Any single record in the view shall be verifiable on its own, as in R-REC-2. |
