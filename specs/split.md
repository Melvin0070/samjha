# Who builds what: Sabari and Melvin

The remaining work, split between two people. Written on 13 December 2026 against `main` at `6eac049`, after an audit of the code, the phone channel and the docs.

- `specs/finale.md` says what finishes each item. This page says who does it, and in what order.
- Where a lane brief under `specs/lanes/` gives a different order, this page wins. The briefs still hold the traps and the detail.
- Hours are for one person with a coding agent. They are estimates.

## If the demo is today

Wave 1 is about 19 hours for Sabari and 20 for Melvin, so it does not fit in one afternoon. Do these first, in this order, and stop when the stage build has to be tagged:

- **Sabari:** S1, S2, S3, then the three questions of S6, then the live English and elapsed time from S4. If S3 is not steady two hours before the demo, show the six terms live and the refusal as a recorded conversation, and say which is which.
- **Melvin:** M1, the call limits and the restart fix from M2, M4, M5, then M6 on the in-memory store. M3 can wait: one laptop runs without it, but records are lost on a restart and phone calls do not show in the compliance view.
- **Both:** one timed rehearsal, then tag.

## Where we are

`npm run check` passes. The voice check, the grader, the phone worker and the keyless recordings work. These are the gaps that matter:

| Gap | Why it matters |
|---|---|
| The insurance question cannot be answered on a live microphone. It runs in a recording and on a phone call only. | It is the turn in our story, and the five minutes on stage depend on it. |
| A refusal is understood only in a few fixed word orders. Other phrasings go to branch review after three tries. | Mentors go off-script. |
| The questions can be answered by repeating. Samjha says a figure, then asks for it. | The whole claim is that she understands, and a juror will test it. |
| Records, the compliance view, cases and the shared store do not exist. | Build depth is half of Round 1, and this is where it shows. |
| Nothing on screen shows how the judge works: no live English, no timings, no elapsed time. | Most jurors will not follow the Hindi, and the hard part is invisible. |
| The stage setup is five terminals and addresses copied by hand. Nobody has rung the Indian number and reached Samjha. | One dropped tunnel ends the live demo. |

## Who owns what

| | Sabari | Melvin |
|---|---|---|
| In one line | Everything she and the officer see and say in the browser | The phone, the stage setup, and everything the lender sees afterwards |
| Lanes | `check/`, which now includes camera identity | `phone/` and `record/` |
| Finale items | 1, 2, 3, 6, 8, 11, and the landing page | 4, 5, 7, 9, 10, and the store |
| Accounts | none needed | Plivo, Vercel, Upstash |

`specs/lanes.json` holds the paths. `npm run lane` checks a branch against them.

## How to use this list

- Work in waves. **Wave 1 is the stage build.** Finish it, rehearse it and tag it before anyone starts wave 3.
- If you are free while the other person is still in an earlier wave, help them first.
- The outcome is fixed and the method is yours. Change the design, split a task or swap in something better, and say so in the pull request. These limits do not move: the model never decides, no key reaches the browser, nothing on screen overclaims, and an eval's `expect` is never weakened.
- A task that does not meet its "done when" at the tag is left out whole.

## Sabari

### Wave 1: the stage build (about 19 h)

**S1. Merge the landing page pull request.** 0.25 h. Merge [pull request 53](https://github.com/Melvin0070/samjha/pull/53) as it stands, so `/demo` stops moving under everyone. The redesign is S11.

**S2. Understand her choice however she says it.** 2.5 h. `src/core/signing-policy.ts` matches whole sentences against a closed list.
- Done when: "बीमा नहीं चाहिए मुझे", "I never asked for insurance" and their Bhojpuri and Maithili forms settle the choice.
- Done when: a bare yes, a prompted yes, a question and a mixed answer still never count as consent. A wrong "chosen" is the failure that matters most.
- Done when: with one recogniser working, the choice is read back for her yes. Today it can never settle.
- Done when: consent has its own eval set in all three languages, with attacks.
- Done when: one exported reader for yes, no and unclear exists. Melvin needs it for M8 and M9, so **merge that part first**.

**S3. The signing check on a live microphone.** 6 to 7 h. **This is the most important task on the page. Start it as soon as S2's reader is merged.**
- Today the officer's start button always opens the older six-term check, and `/api/realtime` refuses signing sessions on purpose (ADR 0013). It needs its own microphone loop that plays issued audio.
- `Vad` in `src/telephony/vad.ts` is pure and already tested on real calls. `ClipRecorder` in `src/agent/clip.ts` already cuts answers. Reuse both before adding a package.
- Done when: the officer starts a signing check and she says six terms, refuses the insurance, the branch removes it, she says ₹39,200, and the loan releases. All by voice, with no typed answer.
- Done when: she can interrupt, silence is asked again, and hold-to-talk is one tap away at the same question.
- Done when: during the insurance question the picture, the progress beads and the sample answers match that question.

**S4. Let a juror see the judge working.** 2 h. The server already returns the English of each line, what each recogniser heard, and the time each step took. No screen shows them live.
- Done when: the officer's side shows live English for both speakers, both recognisers' readings side by side, the verdict with its reason, and the time taken.
- Done when: the result screen shows how long the whole check took.
- Done when: her screen stays free of text she has to read.

**S5. No dead ends.** 2 h. Each of these was found in the code:
- With no keys, the second loan cannot be started at all.
- With the microphone refused, the screen waits on her for ever.
- There is no one-tap move from live voice to hold-to-talk or to a recording.
- The older live check can go round without end on answers that count for nothing. The limit in R-FAIL-13 covers signing checks only.
- `src/app/api/_lib/guard.ts` hides every server error and logs nothing, so a fault on stage cannot be diagnosed. Log the cause on the server, never her words or a number.

**S6. Questions that test understanding, not memory.** 4.5 h, and a paid audio render that needs the team's yes. Covers R-FACT-5, R-FACT-6 and R-FACT-8 to R-FACT-11.

Today Samjha says "you will get ₹38,600" and then asks "how much will you get?", so an echo of the figure passes. A wrong answer gets the same figure in other words and the same question again. Keep the six figures, because they are the legal floor, and add three questions that cannot be answered by repeating:

| Sort | Draft in Hindi | What shows she understands |
|---|---|---|
| **What if** (replaces today's penalty question) | "मान लीजिए दो हफ्ते किस्त छूट गई। कुल कितना जुर्माना लगेगा?" | ₹100. She heard ₹50 a week and has to work it out |
| **Why** (after cash in hand) | "लोन चालीस हज़ार का है, फिर हाथ में कम क्यों आएगा?" | The fee and the insurance are cut first |
| **Why not** (after the penalty) | "कोई कहे कि एक हफ्ता छूटा, दो सौ रुपये जुर्माना दो। आप देंगी? क्यों, या क्यों नहीं?" | No, because the penalty is ₹50 and nobody may ask for more |

- Ask about the penalty only, not "what do you bring next week?". The loan terms do not say when a missed instalment is made up, so that question has two answers, ₹920 and ₹1,790.
- Done when: the three questions run in the signing check in Hindi, Bhojpuri and Maithili, in the app and on a call. Tell Melvin when the lines exist, because a call needs its own clips.
- Done when: an echo, a bare yes or no, and the right figure with no reason do not count as a reason. Attacks for each are in the evals.
- Done when: the mistake she makes picks the explanation. "I get ₹40,000" is answered with what is cut and an everyday example, and then a different case is asked.
- Done when: an unclear reason after two explanations is noted for a person and does not lock the loan. A wrong what-if figure counts as a miss.
- Done when: after the insurance question she is asked why she did or did not choose it. Her reason is kept in her own words and not graded.
- Done when: she hears that the loan costs ₹6,640 more than she gets and says it back. After the insurance is removed the new cost, ₹6,040, is told to her and not asked.
- Watch the time. The check is meant to fit in five minutes, so measure it with S4's clock. If it runs over, cut the cost question first, never these three.
- Have the wording heard by a native speaker (T2). These lines are drafts.

**S7. Try it on the stage phone.** 1.5 h, with Melvin as the second person.
- Done when: the signing check has been run on Android Chrome with the headset. Try interrupting, whispering, English, a prompt from a second person, and a lost network.
- Done when: each wrong verdict is an eval line, and the notes are in the docs.

### Wave 2: depth (about 14 h)

**S8. "Try to break it" page.** 2.5 h. New, and not in the original twelve items. Half of Round 1 is build depth, and this puts ours in a mentor's hands.
- Done when: a mentor picks a term, speaks or types any answer, and watches it pass through each step: both recognisers, the numbers found, the agreement check, the grader's reason, the verdict.
- Done when: it has a few one-tap attacks from `evals/redteam.jsonl`, uses the same engine as the check, and can release nothing.

**S9. Her need, and the amount she wants.** 4 h. Item 2.
- Done when: the four application questions are kept in her own words and not graded.
- Done when: a lower amount at signing ends the check as changed, and Samjha never says whether she can afford the loan.
- Done when: the private check's questions and grading are in `src/core/` for the app and the phone. **Merge that part first**, because M9 waits on it.

**S10. A gold loan and a bank loan through the same check.** 5 h. Items 3 and 8, built together because they need the same change.
- Done when: both loans run the whole check, and a test fails if any check logic names a loan type.
- Done when: neither asks more than ten facts, and every existing eval passes unchanged.
- The release route expects six facts today. Agree the new rule with Melvin before you start.

**S11. The landing page.** 2 h. The first thing a juror opens.
- Done when: it looks like this product and not a template, every figure comes from the seed loan or `docs/pitch-sources.md`, and it leads to `/demo` in one tap.

### Wave 3: breadth (about 11 h)

**S12. Camera identity on the phone.** 6 h. Item 6, as `docs/adr/0012-identity-signals-on-the-device-no-aws.md` sets it. Needs the team's yes to add `@mediapipe/tasks-vision`.
- Done when: the camera is announced and can be refused, the server draws the challenge, and head turn and mouth movement are measured on the phone.
- Done when: a doubtful result goes to a person, no image leaves the phone, and the record says the face was not matched.

**S13. A check with no signal.** 5 h. Item 11.
- Done when: in flight mode the recorded lines play and her answers are held encrypted on the phone. The loan stays locked until the server has graded them.

## Melvin

### Wave 1: the stage build (about 20 h)

**M1. One command for the stage, and a check that it is ready.** 3 h.
- Done when: one command starts the app, the worker and the tunnels, and sets the tunnel address in both processes. Use a production build, not `npm run dev`.
- Done when: a second command says ready or names what is wrong: the worker reached through its tunnel, matching keys on both sides, carrier, store, and calls left today.
- Done when: `npm run doctor` and `.env.example` name the variables the code reads. Doctor still asks for `PUBLIC_BASE_URL`, which nothing uses.
- A quick tunnel has no uptime promise, carries no server-sent events and changes its address each time. If you own a domain on Cloudflare, a named tunnel removes that risk.

**M2. Make the call hard to break.** 2.5 h. Each of these was found in the code:
- Twenty calls a day is the only limit that works, and refused attempts count towards it. Rehearsal and mentors can use it up.
- An inbound call has no limit on length, on how many run at once, or on how many come in a day. Each one costs money.
- After a worker restart, the second call of a signing check starts again on the old amounts. It should say nothing and end (R-TEL-23).
- If the carrier stops sending audio, or grading never returns, the call hangs.
- She hears two to five seconds of silence while an answer is graded. Play something short.

**M3. The shared store.** 3 h. Upstash Redis behind `Store` in `src/app/api/_lib/store.ts`.
- Done when: it is chosen by its variables, memory is used with no key, and the setup screen says which is live.
- Done when: it **fails closed**. If a configured store cannot be reached, the action is refused by name and memory is never used in its place (ADR 0013).
- Done when: the app and the worker see the same data, and a call survives a worker restart.

**M4. A release that cannot happen twice or say the wrong thing.** 2 h.
- Done when: a second release is refused by the store, whichever process answers.
- Done when: a changed or declined check is refused with its own reason. Today both say "not all six facts have passed".
- Done when: the release route has tests, and `scripts/e2e.mjs` covers refuse, revise and release.

**M5. Sealed records, from the app and the phone.** 3 h.
- Done when: every check that ends is saved once with its outcome, choices, flags, start and end times, channel and seal. Phone calls are included.
- Done when: it holds no audio, image, token, phone number or officer's name.

**M6. The compliance view, and a seal you can break.** 4 h. Item 5.
- Done when: one page shows counts by branch and product, add-ons not chosen, coaching flags and the median time. The check just run is on it.
- Done when: a juror can change one word in a copy of a record and watch the seal fail at that turn. This is new, and it makes "sealed" something they can see.
- Done when: seeded records are labelled as seeded, and no count names an officer.

**M7. Rehearse on real calls and write down what happened.** 2 h. Needs the account owner and the test phone, and costs money.
- Done when: the Plivo number is pointed at the worker and someone has rung in.
- Done when: these have been heard on a real line: a signing call with the second call after it, an interruption on purpose, keys 0, 1 and 2, and a stream cut by hand.
- Done when: the results and a latency figure are in `src/telephony/AGENTS.md` and under "Checked by hand" in `specs/requirements.md`. Until then those parts are described as simulated.

### Wave 2: depth (about 13 h)

**M8. A complaint that becomes a case.** 5 h. Item 4. Needs M5 and the yes-or-no reader from S2.
- Done when: she says an agent wants ₹500 extra, hears it read back, says yes, and gets a number, a desk and a date 30 days away.
- Done when: the case is in her sealed record and never goes to the person it names.

**M9. The private check, and ringing in to hear her loan.** 5 h. Items 7 and 9. Needs the questions from S9.
- Done when: the call asks whether she can talk alone, whether she still wants the loan, and whether anyone asked her for money. Anything but a plain yes becomes a case.
- Done when: someone who rings in can hear the demonstration loan. A caller's number never unlocks a personal loan (ADR 0013).
- Done when: zero really books a callback that a person can see. Today nothing reads it.

**M10. The simulated call, in the app.** 2.5 h. Today it runs only in a terminal, so a visitor to the hosted app never sees the phone channel.
- Done when: `/demo` plays a whole simulated call with its turns, labelled as simulated, with no keys.

### Wave 3: breadth (about 9 h)

**M11. The lender's side.** 6 h. Item 10. Needs the loan shape from S10.
- Done when: a photo of a sanction letter is read into figures, shown beside the document, and used only after a named person confirms them and the sums add up.
- Done when: a drafted line is never spoken until compliance approves it, and the payout account cannot change after the check starts.

**M12. Samjha calls back.** 3 h. The rest of items 9 and 12.
- Done when: a decision on a case is told to her by phone, and the 30-day check-back can be started by hand and lands in her record.

## Together

| | What | When | Lead |
|---|---|---|---|
| T1 | **Real voices.** Record both of you and anyone willing saying right, wrong and off-script answers, about 60 clips, and run them through the judge. Keep the clips out of git and publish only counts. Every accuracy figure we have today comes from synthetic speech. A paid run. | After S3 | Sabari |
| T2 | **A native speaker** of Bhojpuri and of Maithili listens to the lines and says what sounds wrong. | Any time | Sabari |
| T3 | **The pitch.** The order is problem, date, live refusal, the judge at work, the sealed record, who pays, what is not done. Update the deck and video from Round 2. Ask the organisers for the slot length and what must be handed in: their public page gives neither. | Start during wave 1 | Melvin |
| T4 | **Two timed rehearsals** on the stage phone. In the second, switch off the store, the carrier and the live voice one at a time. | End of wave 1 | Both |
| T5 | **Tag the stage build**, then make the status tables in `README.md`, `docs/product.md` and `docs/overview.html` match it. | After T4 | Melvin |

## Where you need each other

Merge these first and tell the other person the same hour.

| From | What | Needed by |
|---|---|---|
| Sabari, S2 | The yes, no and unclear reader | M8, M9 |
| Melvin, M5 | The function that saves a record | S3, for checks that end before release |
| Sabari, S9 | The private check's questions and grading | M9 |
| Sabari, S10 | Loans and facts as data, and the new pass rule | M4's route, M11 |
| Melvin, M3 | The shared store on the laptop | S13 |

Both of you touch `src/components/SamjhaApp.tsx`, `src/lib/api-types.ts` and `scripts/e2e.mjs`. Add only the lines that register your work, and change a shared contract in its own small pull request.

## Decisions only you can make

1. **Keys on the hosted app.** ADR 0014 says the Vercel app is keyless. It answered `mode: keyed` on 13 December. Keyed, anyone can try the live voice, but they spend your credit, and the limits reset with each server process. Keyless is safe but shows only recordings. Suggested: keep the keys through judging, set a spending cap with each provider, then remove them.
2. **Upstash.** Someone has to create the database. Without it M3 stops at the adapter and records last only until a restart.
3. **Paid runs.** Audio for S2, S6, S9 and S10, real calls in M7, and the real voice test in T1.
4. **The MediaPipe package** for S12.
5. **The Plivo number.** Pointing it at Samjha changes what it does for everyone who rings it.

## Taken off the list

Dropped because they cost hours and no juror or borrower would notice. They stay in `specs/tasks.md` for later where they have an ID.

| Dropped | Why |
|---|---|
| Playing and recording a call when the stream fails (P-TEL-14) | The promise that a person will call is built and covers the same failure. |
| Samjha speaking English | Live English on the officer's side (S4) answers the same need, with no new audio. |
| Replay protection across many servers | The stage runs on one laptop. M4 covers the release. |
| Moving the hosted functions to Mumbai, and closing a stream before 300 seconds | Calls no longer run on Vercel (ADR 0014). |
| Matching the officer's voice, and one voice throughout | ADR 0013 rules out the speaker model they needed. |
| Streaming recognition, the TypeScript 7 upgrade | Risk on the day, with nothing to show for it. |
