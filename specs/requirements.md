# Samjha requirements

Samjha releases a microfinance loan only after the borrower says its terms back aloud, in her own words.
Requirements use EARS phrasing. Every test and eval case cites one of these IDs.

## Users

- **Borrower**: woman, 25–55, joint-liability group in Bihar or eastern UP. Speaks Bhojpuri, Maithili or Hindi, mixes English numbers. Cannot read. Uses the officer's phone at a noisy group meeting.
- **Officer**: picks the loan and language, then hands over the phone.

## Seed loan

₹40,000 principal − ₹800 fee − ₹600 insurance = ₹38,600 in hand. ₹870 every Tuesday × 52 weeks = ₹45,240. ₹50 per missed week. Insurance clears the loan if she dies. 3-day cooling-off. The borrower is illustrative.

## Voice flow

| ID | Requirement |
|---|---|
| R-VOICE-1 | The borrower's only required input shall be her voice; no borrower screen shall require reading or typing. |
| R-VOICE-2 | When a session starts, Samjha shall greet her and state that the check is of Samjha's explaining, not of her. |
| R-VOICE-3 | For each of the six facts (cash in hand, weekly instalment and day, number of weeks, total repayment, what insurance covers, late penalty), Samjha shall speak the fact, then ask an open question that cannot be answered with yes or no. |
| R-VOICE-4 | Samjha shall speak in the language the officer selected and shall never ask her to switch language, whatever language she answers in. |
| R-VOICE-5 | Fixed lines shall exist in Devanagari for Hindi, Bhojpuri and Maithili, with numbers written as words. |
| R-VOICE-6 | When all six facts pass, Samjha shall tell her she understood everything and that she may refuse within the cooling-off period. |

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
| R-FAIL-2 | When there is silence or under 0.8 s of speech, Samjha shall ask her to speak up; the attempt shall not count. After three in a row the officer shall see "Move away from group". |
| R-FAIL-3 | When confidence is below 0.7 but a number was heard, Samjha shall read her number back. "Haan" confirms only her own number; a new number replaces it; a bare "nahi" counts as a failure. |
| R-FAIL-4 | When a second speaker says a number or prompts her ("bolo", "bol do"), the attempt shall be voided and not counted, Samjha shall say that only she should speak, and a coaching flag shall be logged that the officer cannot clear. |
| R-FAIL-5 | When she asks a question mid-flow, Samjha shall answer from the loan record and return to the same fact. |
| R-FAIL-6 | After three counted failures on one fact, Samjha shall stop kindly, the officer shall see "Needs branch review" with the reason, and the loan shall stay locked. |
| R-FAIL-7 | A fact shall never pass without a server-side grade. |

## Record and release

| ID | Requirement |
|---|---|
| R-REC-1 | Every turn shall be logged as {seq, ts, speaker, lang, factId, textOrig, textEn, verdict, prevHash, hash}, chained by SHA-256. |
| R-REC-2 | The ledger shall be verifiable: changing, removing or reordering any turn shall be detected. |
| R-REL-1 | "Release loan" shall stay disabled until six of six facts have passed. |
| R-REL-2 | The release endpoint shall refuse any session whose signature or ledger does not verify, or that has fewer than six passes, whatever the client sends. |
| R-REL-3 | A session under branch review shall never be releasable. |

## Running without keys

| ID | Requirement |
|---|---|
| R-RUN-1 | `docker compose up` shall start the app on port 3000 and show the main screen with no `.env` file and no API keys. |
| R-RUN-2 | Without keys, the full teach-back flow shall still complete using pre-rendered audio, browser speech recognition where available, and bundled sample answers. |
| R-RUN-3 | Each provider layer shall show "key not set" when it is running on its keyless fallback. |
| R-RUN-4 | API keys shall be read on the server only and shall never reach the browser. |

## Out of scope

Login, payments, real disbursement, admin dashboard.
