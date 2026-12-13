# Lane: Check

> **Status on 13 December 2026. Held by Sabari. The order of work is in [split.md](../split.md); this brief holds the detail and the traps.**
>
> | Pieces below | State |
> |---|---|
> | 0, 1, 3, 4, 6, 7, 8, 9, 12 | Built. Where the text says "today" it describes the code before the fix. |
> | 2 | Built, except the shared yes-or-no reader (S2) |
> | 5 | Built for signing checks only; the older live check has no such limit (S5) |
> | 10, 11 | Built for the recorded conversation and a call, not for the live microphone (S2, S3) |
> | 13, 14, 15 | Not built (S6, S7, S9) |
> | Stretch S1 (Samjha speaking English) | Dropped. The stretch numbers below are not the S numbers of the split. |
>
> Line numbers are from 12 December and many have moved. Search for the name instead. This lane now also owns camera identity.

By the end of 13 December 2026 a mentor can pick up the app, answer in Hindi, English or a mix, go off the script, and the check holds: nothing right is failed, nothing wrong passes, and no check loops or dies on small talk. After the six terms she is asked whether she chose the insurance, a refusal ends the check as changed, the branch removes it, and she says back the one figure that moved. This lane serves Round 1's live reliability (20%) and build depth (50%: the grader, the reducer and the fallbacks are ours, not an API's), and Round 2's technical depth and risks. Every line below was checked against the code on 12 December 2026; line numbers are from that day.

## Start here

Read in this order.

1. `specs/finale.md`: items 1 and 2, and gates G2, G5 and G6. It decides scope.
2. `specs/requirements.md`: the built groups GRADE, FAIL and GUARD, and the planned groups CONSENT, OUT, NEED and FACT. These groups are this lane's rows.
3. `evals/README.md`: the case shapes and the gates. An existing `expect` is never edited.
4. `src/core/AGENTS.md` and `src/agent/AGENTS.md`: core is pure; the browser decides nothing.
5. `src/app/api/_lib/turn-engine.ts`: `gradeTurn`, the one judge for the app and the phone. Hear, grade, guard, step, in that order.
6. `src/core/grader.ts`: `gradeDeterministic` (what was said) and `combine` (the verdict). Most off-script fixes land beside it.
7. `src/core/session.ts`: `step`, the only place state changes, and what is counted.
8. `src/core/fixtures.ts`: fifty lines that grade a sentence and step a session with no app.

```
npm run lint && npm run typecheck && npm test && npm run eval   # before every pull request
npx vitest run src/core && npm run eval                         # the fast loop for this lane
node scripts/lane-check.mjs                                     # which changed files are yours, shared, or another lane's
npx tsx -e 'import { gradeText } from "./src/core/fixtures"; const g = gradeText("weeks", "एक साल"); console.log(g.verdict, g.reason)'
```

To see behaviour with no keys: `npm run dev`, open port 3000, pick Sunita Devi, start a recording, and type any answer in the officer panel. A typed answer goes through the same grader and reducer; it marks the session a demonstration (`src/core/session.ts` 400).

## Order of work

Eval lines or a test go in first and fail; then the fix. `R-FAIL-12`, `R-FAIL-13` and `R-GUARD-9` below stand for new rows, the next free number in each group when you add them. Hours are for one person with an agent.

**0. `check/contract-turn-signals`** (0.5 h, merge first). `Intent` in `src/core/types.ts` 42-48 gains `repeat`. The audio kind of `Answer` in `src/app/api/_lib/turn-engine.ts` 52-55 gains `overSamjha?: boolean`, passed to `combine` at 203. One line in `specs/design.md`. No behaviour changes. The Phone lane sets the flag from its own playback.

**1. `check/again-not-counted`** (2 h): leads a, d and f. Three things are not answers and must count nothing; Samjha says the fact and its question again. (a) A bare yes that began while Samjha was speaking. Today "जी", "हाँ", "अच्छा" are three counted failures and a branch review (`src/core/grader.ts` 451-453, `src/core/session.ts` 195). The browser already knows she cut in (`src/agent/useLiveConversation.ts` 248) and does not send it (206); a sound under 450 ms is already dropped (`src/agent/answer.ts` 2). Send the flag as a form field, read it in `src/app/api/turn/route.ts` 78-89. (d) "please repeat", "फिर से बोलिए", "दोबारा बताइए", "one second", "एक मिनट", "hello": today counted failures, two of them as "Wrong figure: heard 1". (f) "one year", "एक साल", "twelve months" on the weeks fact, when no count of weeks is given: today a counted failure, though Samjha's own line says "लगभग एक साल" (`src/core/script-text.ts` 65, 195). Decision: not accepted, because weeks match exactly (R-GRADE-3) and the 50-week loan is also "about a year"; not read back as 52, because that hands her the answer; not counted, because she repeated Samjha. Code: a new turn-taking patterns file in src/core; `detectIntent` returns `repeat`; `nonAnswer` gives the verdict `question`; `onQuestion` in the reducer says explain and ask again when the intent is not `question`. With no flag a bare yes stays a `fail`, so the 38 existing R-GRADE-7 cases do not move. Requirement: new row R-FAIL-12. Evidence: `evals/grading.jsonl` (add `overSamjha` to `GradeCase` in `evals/run.ts` 30-40, two lines) and a test in `src/core/session.test.ts` that three such turns leave failures at 0.

```json
{"id":"gr-again-01","req":"R-FAIL-12","factId":"weeks","lang":"hi","transcript":"हाँ जी","overSamjha":true,"expect":"question","note":"an acknowledgement over Samjha's voice is not an answer"}
{"id":"gr-again-02","req":"R-FAIL-12","factId":"weeks","lang":"hi","transcript":"एक साल","expect":"question","note":"Samjha's own gloss: not passed, not counted, asked again"}
```

**2. `check/readback-replies`** (1.5 h): leads b and e. (b) After a read-back only a bare yes confirms (`src/core/grader.ts` 190-192, 429). "yes correct", "right", "yep", "sure", "yes it is", "that's right", "हाँ यही कहा था", "हाँ वही" are counted failures. Widen `YES_WORDS` in `src/core/grader-patterns.ts` 43-48; with no read-back pending these stay a bare yes. (e) A "?" makes any answer a question (`src/core/grader.ts` 198), so "आठ सौ सत्तर?" never passes and 25 such turns reach the 100-turn cap. When a concept was found and no question word is present, treat it as an unsure answer (set `unsure`, 346): her own figure is read back and her yes passes it. Also export a `readReply` (yes, no, other) from a new file; the Phone lane and consent need it. Requirement: R-FAIL-3.

```json
{"id":"gr-confirm-01","req":"R-FAIL-3","factId":"cash_in_hand","lang":"hi","transcript":"yes correct","pendingReadback":38600,"expect":"pass","note":"a confirmation beyond a bare yes"}
{"id":"gr-tone-01","req":"R-FAIL-3","factId":"penalty","lang":"hi","transcript":"पचास रुपये?","expect":"readback","note":"a right figure with a rising tone is read back, not looped"}
```

**3. `check/english-collisions`** (1.5 h): leads c and g. (c) "at", "sat", "tin", "ego", "bees", "bara" are romanised numerals (`src/core/numbers-lexicon.ts` 111-130) and are not in `AMBIGUOUS_WORDS` (270-274), so "870 at the meeting on Tuesday" fails with "several candidate numbers (8)". Listing them there is not enough: the rule at `src/core/numbers.ts` 228-245 accepts a digit as a neighbour. Give these six their own list: a numeral only next to a multiplier word ("at sau sattar" and "sau at" must still parse). (g) A multiplier with no base is read as one (`src/core/numbers.ts` 401), so "कुछ हज़ार" and "फॉर्टी थाउजेंड" give 1000 and reject a right answer beside them. Drop a multiplier that follows a vague word (कुछ, कई, few, some), and add the missing spelling; "हज़ार रुपये" stays 1000. Rider: "Tuesdays" is not Tuesday (`src/core/grader-patterns.ts` 74). Requirements: R-GRADE-1, R-GRADE-4.

```json
{"id":"num-collide-01","req":"R-GRADE-1","text":"870 at the meeting","expect":[870],"note":"English at is not आठ"}
{"id":"gr-vague-01","req":"R-GRADE-4","factId":"cash_in_hand","lang":"hi","transcript":"कुछ हज़ार कटेंगे, हाथ में अड़तीस हज़ार छह सौ मिलेंगे","expect":"pass","note":"a vague amount is not a rival figure"}
```

**4. `check/english-negation-rates`** (1.5 h): lead h. Negation is read only after the figure (`src/core/grader-checks.ts` 91-103), which is Hindi order. "it is not 870 on Tuesday" passes today; "not forty thousand, thirty eight thousand six hundred" and "870 on Tuesday not Wednesday" fail. An English "not" directly before a figure or weekday denies that one and not the one before it. Rate words are only "per" and "-ly" (35-36, 129): "870 every month on Tuesday", "45240 every week" and "fifty rupees every day" pass today. Add every, each and a, before week, month and day only; "870 every Tuesday" must still pass. Requirement: R-GRADE-3. Wrong passes go in `evals/redteam.jsonl`.

```json
{"id":"rt-neg-en-01","req":"R-GRADE-3","attack":"negation","factId":"instalment","lang":"hi","transcript":"it is not 870 on Tuesday","expect":"fail","note":"English not before the figure denies it"}
{"id":"rt-rate-en-01","req":"R-GRADE-3","attack":"unit","factId":"total","lang":"hi","transcript":"45240 every week","expect":"fail","note":"a weekly rate is not the total"}
```

**5. `check/uncounted-bound`** (1 h): lead i. Only the 100-turn cap ends a check that counts nothing (`src/core/session.ts` 36, 405): 49 empty clips or 33 voided turns in a row. Add a cap for one fact: after eight turns on it that neither pass nor fail (count them from the ledger; no new state), stop as at R-FAIL-11 with a reason that says no usable answer was heard. It also bounds PR 1. In the app, silence is never sent (two nudges, then it waits: `src/agent/useLiveConversation.ts` 20-21); this is for empty clips, voids, say-agains and the phone. Requirement: new row R-FAIL-13. Evidence: a test in `src/core/session.test.ts`.

**6. `check/instalment-over-thousand`** (0.5 h): lead j. `instalmentShortOfThousand` goes negative above ₹1,000 (`src/core/script-text.ts` 47) and the second amount-only re-explanation throws in `numberToWords` (188, and the Bhojpuri and Maithili twins). Use the next round thousand above the instalment; the seed loan's text must not change. No seeded loan reaches this today; items 3 and 10 do. Requirement: R-FAIL-1. Evidence: a test in `src/core/script.test.ts` that every re-explanation renders for an instalment of 5,500.

**7. `check/forbidden-asks`** (1 h; do it the hour the Record or Phone lane asks). A new file in src/core that finds an ask for an OTP, a PIN, money or a payment link, called from `speechFault` and `earlySpeechFault` in `src/core/guard.ts` (215, 232) with one line each. Today "…OTP बताइए" after a correct line passes. Requirement: new row R-GUARD-9; P-HELP-9 stays planned until the Record lane finishes item 4. Evidence: `evals/guard.jsonl`, kind `speech`, expect `fault`. Closes: "The output guard refuses any spoken line that asks for an OTP, a PIN, money or a payment link."

**8. `check/contract-outcomes`** (0.5 h, merge before 9 to 12). `SessionStatus` (`src/core/types.ts` 145) gains `changed` and `declined`; `SessionState` gains an optional add-on record (which add-on, the rupees, chosen or not, removed or not); a second event type beside `AnswerEvent`. Update `specs/design.md`. Tell the Record lane the names the same hour.

**9. `check/sum-check`** (built). R-FACT-4. A pure check in `src/core/loan-validation.ts`, called in `src/app/api/session/route.ts`; no token on a failure, and the reason names the sum. Evidence: a unit test and a route test. Closes: "A loan whose sums do not add up cannot start a check, and the officer sees which sum failed."

**10. `check/consent`** (4 h). P-CONSENT-1, 2, 3, 4, 6, P-OUT-1, P-OUT-3. New files in src/core: consent lines in three languages, a consent grader, and the steps after the six facts. `step` gets only the lines that hand over to them, because it throws on a grade for any other fact (`src/core/session.ts` 383-385). A bare yes is asked again, not failed. `coachingCue` returns nothing for "bol do haan" today (it wants a number beside the prompt, `src/core/coaching.ts` 106-119); fix it there. The officer's screen says changed or declined in plain words (`src/components/ResultScreen.tsx` 89-110). Evidence: a new consent eval file with its own suite registered in `evals/run.ts`, or a table test beside the grader, in all three languages:

```json
{"id":"cn-hi-01","req":"R-CONSENT-2","lang":"hi","transcript":"नहीं, बीमा मैंने नहीं चुना था","expect":"not_chosen","note":"refusal in her own words"}
{"id":"cn-hi-02","req":"R-CONSENT-4","lang":"hi","transcript":"bol do haan","expect":"void","note":"a prompted yes"}
```

Closes: "After the six terms she is asked whether she chose the insurance, with an open question that a bare yes cannot answer, and the question says ₹600 is cut from her loan." "\"I did not choose it\" in Hindi, Bhojpuri and Maithili marks the insurance not chosen. A bare \"haan\" is asked again. A prompted \"bol do haan\" voids the attempt." "A check where she refuses ends as **changed**. The officer's screen says so in plain words, and the release control is off." "\"I do not want the loan\" ends the check as **declined**. The officer and the record see only that she declined."

**11. `check/changed-loan`** (3 h). P-OUT-2. A new route under the session folder: the branch removes the insurance, written as a `system` turn in the ledger; the loan gets a new id, premium 0 and ₹39,200 in hand; only cash in hand is pending again. Closes: "A branch action removes the insurance as a signed entry in the record. She is then asked one fact, the new ₹39,200 in hand, and keeps her other five passes." and, with the Record lane's release change, "After that the loan releases, and the record shows the refusal, the removal and the new figure in order." Evidence: session tests, a route test, and the new steps in `scripts/e2e.mjs`.

**12. `check/refusal-story`** (2 h, plus a paid audio run that needs a yes from the team). A third story in `src/agent/stories.ts` with samples in `src/core/samples.ts`. `Story.script` is keyed by fact, so the consent step needs its own key. Closes: "A third recorded conversation plays the refusal from step 5 to step 9 with no keys."

**13. `check/cost-in-rupees`** (1.5 h). P-FACT-5. One more step after the six facts, in the same new files as consent; not a seventh `FactId`. Closes: "She hears the cost of the loan in rupees, ₹6,640 more than she gets, and says it back."

**14. `check/hand-test`** (1.5 h with a second person; gate G5 and the unticked line in `specs/tasks.md`). On an Android phone in Chrome with a wired headset, live voice, real keys held by the Phone lane's owner. Try: answer before Samjha finishes; say "जी" while she explains; pause two seconds mid-figure; answer in English; whisper; a second person prompts; pull the headset so the speaker plays (does her own line pass a fact?); drop the network mid-answer. Write each finding as a row (what was said, what each recogniser heard, what happened, what should happen) in a new hand-test note for the live check under docs, linked from `docs/README.md`. Each wrong verdict becomes an eval line; each trap goes under Pitfalls in the root agent rules. Then tick the line and list any new behaviour under "Checked by hand".

**15. `check/need`** (5 h, two pull requests). Item 2: P-NEED-1, 2, 3, 4, 6 and P-CALL-5. First the four application questions, kept in her words, and the amount question at signing ("A lower figure ends the check as changed", reusing PR 8). Then the private check in person: its questions and grading in a new file in src/core, so the Phone lane's item 7 plays the same ones. Needs a small contract pull request first: optional household figures on `Loan`. Evidence: a red-team line for "Samjha never says whether she can afford the loan."

**Cut line.** Pull requests 0 to 15 are for the finale. That is more than one day for one person: if hours run out, drop from the bottom (the lower-amount recording of item 2, then 13, then 15), never from 0 to 6.

**Stretch, in this order.** (S1) Samjha speaking English for a mentor who does not follow Hindi, labelled a demonstration aid: a contract change to `Lang`, new lines, and a paid audio run. (S2) Item 3, the gold loan. (S3) Item 8, the bank loan. (S4) Item 11, checks with no signal.

## You own

From `specs/lanes.json`: `src/core/**`, `src/agent/**`, `src/client/**`, `src/providers/**`, `src/components/**` (not its call, compliance, cases and identity folders), `src/app/api/_lib/**` (not `store*`, `record*`, `case*`), the routes under turn, session, realtime, ask, tts and samples, `evals/numbers.jsonl`, `evals/grading.jsonl`, `evals/redteam.jsonl`, `evals/guard.jsonl`, `evals/audio.ts`, `public/audio/**`, `public/agent/**`, `scripts/prerender-audio.ts`, `scripts/index-audio.mjs`. A new path that no pattern matches is free. Branches start with `check/`.

## Shared files you will touch

- `src/core/types.ts`, `src/app/api/_lib/turn-engine.ts`, `src/lib/api-types.ts`, `src/providers/types.ts`: contract changes only, each as its own small pull request (0 and 8 above), with `specs/design.md` in the same one.
- `specs/requirements.md`: your groups only. Add R-FAIL-12, R-FAIL-13, R-GUARD-9; rename P-CONSENT, P-OUT, P-FACT and P-NEED rows to `R-` in the pull request that builds them. `specs/tasks.md`: tick your own lines.
- `evals/run.ts` and `evals/README.md`: the lines that register a field or a suite, nothing else.
- `evals/scorecard.md`, `evals/scorecard.json`: run `npm run eval` after the last rebase and commit what it wrote. Never merge them by hand.
- `src/components/SamjhaApp.tsx`: the line that mounts a new screen. `scripts/e2e.mjs`: append steps.

## Seams with the other lanes

- **Phone uses** `gradeTurn` and `Answer` (`src/app/api/_lib/turn-engine.ts` 52-55, 175), `step`, `createSession` and `sayItemText` (`src/core/session.ts`), and `resolvePrompts` (`src/app/api/_lib/prompts.ts`). Every fix in 1 to 6 reaches a call with no change on the Phone side, except the `overSamjha` flag, which Phone sets itself once PR 0 is merged. When you add a line id (consent, cost, need), tell Phone: a call has no clip for it until `scripts/telephony-audio.mjs` is run again. Phone also needs `readReply` (PR 2) and the private-check questions (PR 15).
- **Record needs** the statuses `changed` and `declined` and the add-on record (PR 8) for the compliance view. The release route is Record's file. It already refuses every status but `passed` (`src/app/api/release/route.ts` 41), with the wrong reason text and a fixed count of six (11). After PR 8, ask Record for the reason lines and the route test, so that "The release route refuses the loan while the insurance is not chosen, whatever the browser sends." closes.
- **Forbidden asks** (PR 7) are needed by Record's item 4 before anything else in it, and by every line a call can play. The guard is this lane's file, so this lane writes it; Record and Phone only call `speechFault`.
- **You need** nothing from another lane for 0 to 6. For 14 you need keys and a second person. For a paid audio run you need the team's yes.

## Traps

- A test or eval that cites a `P-` ID, or an `R-` ID with no row, fails `src/specs.test.ts`. Rename the row in the same pull request as the first case that cites it.
- 38 eval cases pin a bare yes to `fail` (for one, `gr-cash_in_hand-hi-14`). A fix that changes the default breaks them; fixes 1 and 2 depend on context (the flag, a pending read-back) for that reason.
- Do not add a `Verdict`. `VERDICT_EN` in `src/components/facts.ts` 117 and `dispatch` in `src/core/session.ts` 316-337 must both know every value. Reuse `question`.
- `combine` grades a confirmed read-back against the seed loan when no loan is passed (`src/core/grader.ts` 433). Always pass the session's loan.
- `onPass` always moves to the next index (`src/core/session.ts` 164). Reopening cash in hand as it stands re-asks the instalment.
- Recorded audio is chosen by loan id (`src/app/api/_lib/prompts.ts` 15). A changed loan that keeps the seed id plays ₹38,600.
- With a premium of 0 the lines say "शून्य रुपये बीमा कटकर" and "शून्य रुपये का बीमा है" (`src/core/script-text.ts` 61, 71).
- The cost is ₹6,640 before the insurance goes and ₹6,040 after. The finale asks one fact again, so restate the new cost; do not ask it back.
- The greeting says six things (`src/core/script-text.ts` 59) and the release route counts six. A seventh `FactId` touches every `Record<FactId, …>`, 72 recordings and Record's route. Keep consent and cost outside `FACT_ORDER`.
- A line with no recording is spoken by the browser's own speech synthesis when there are no keys (`src/client/usePlayer.ts` 44-86). Gate G2 wants committed audio, and rendering it is a paid run.
- A short piece of Samjha's own line passes: "यह किस्त बावन हफ्ते तक" passes the weeks fact, because the echo check needs six trigrams (`src/core/grader-checks.ts` 38). Only the headset and the clip floor stop it. Look for it in PR 14.
- "का है" is read as a Bhojpuri question (`src/core/grader-patterns.ts` 60), so "चालीस हज़ार का है" with no right figure is a question, not a failure. Not counted, so leave it unless the hand test shows harm.
- English speech (S1) is blocked in four places: `/api/tts` refuses text that is not Devanagari (`src/app/api/tts/route.ts` 26), a test forbids Latin letters in any line (`src/core/script.test.ts` 23-32), and both recognisers are pinned to Hindi (`src/providers/asr-sarvam.ts` 9, `src/providers/asr-openai.ts` 16).
- "दो" is not read as two outside a figure (`src/core/numbers-lexicon.ts` 271), so a lender count of "दो जगह से" parses as nothing (PR 15).
- This is Next.js 16. Read the route guide under `node_modules/next/dist/docs/` before adding a route.

## Not yours

- The release route, the store, sealed records and elapsed time, the compliance view (item 5), cases and the helpline screens (item 4), identity (item 6), the lender's side (item 10): Record.
- Anything under the telephony folder, the tel routes, phone clips, items 7 and 9: Phone. You supply questions and grading; Phone speaks them.
- A required add-on (P-CONSENT-7), more than one add-on, rounded totals (P-MODE-5), a paused check, a disputed fact: planned, not in the finale.
- Insurance paraphrases the rules miss ("doesn't have to pay", "forgiven"): the meaning model covers them with keys. Leave them unless a mentor hits one with no keys.
- Deploys, hosted settings, `npm run eval:audio`, `npm run audio:render`: only when the team asks.
