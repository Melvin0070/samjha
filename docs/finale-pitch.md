# Samjha · Team Miruku

Rehearsal draft for India Runs on Voice, 13 December 2026. The [stage plan](../specs/finale.md#the-five-minutes-on-stage) budgets five minutes. Confirm the actual slot at the briefing. The times below are editing targets, not measured run times.

## Choose the demonstration before taking the stage

Check the [stage setup](local-deploy.md), then open the setup screen on the stage build. Use the home page, or `/demo` after the landing page ships. Pick Sunita Devi, ₹40,000 and Hindi. Use a headset. Keep **Illustrative loan · No money moves** visible in the slides and recording.

- **Recorded signing is the default.** Choose **Insurance refusal**. Say “Both voices are recorded. The server grades the sample answers as we go.” The script supplies the answers. This run cannot demonstrate speech recognition.
- **Live signing requires a successful rehearsal** of the whole refusal and revision on the same build, device and network. Say “My teammate is playing Sunita. You're hearing her answer live.” **Hand over the phone** on the older build runs only the six terms. If that is the only live path, show one term if time permits, then switch to the prepared recording and announce “This is a separate, recorded signing check.”
- **If the app or audio fails**, show a local screen capture from rehearsal, labelled **Recorded rehearsal**. If none is available, walk through the slide amounts as an example. Never narrate a successful check over a locked result. Omit unverified features, including carrier calls, from the stage run.

## Slide copy and stage script

### 1 · Whose choice was the ₹600? · 0:00

**On screen** — Sunita's thumbprint · ₹40,000 loan · ₹38,600 in hand

“Imagine Sunita at a group meeting in Bihar. She can tell you her weekly instalment. Can her thumbprint tell you whether she chose the insurance? In this example the lender deducts an ₹800 fee and ₹600 for insurance. Before she signs, let's give her a chance to change that.”

Small caption for context — In the [MFIN–NCAER study, p. 12](https://ncaer.org/wp-content/uploads/2026/04/MFIN-NCAER_Study_2026.pdf#page=18), 98.5% of respondents could give their instalment amount. Only 1.5% knew the all-inclusive rate. These are survey findings. Sunita is fictional.

### 2 · 1 January 2027 · 0:20

**On screen** — Selling without explicit consent counts as mis-selling.

“That's the effective date in RBI's new directions for covered non-banking financial companies. Voice is our design choice. We want to catch an unwanted deduction while the branch can still change the offer.”

Slide footer — [RBI/2026-27/123, paragraphs 3(2) and 6(9A)(iii)](https://www.rbi.org.in/Scripts/NotificationUser.aspx?Id=13493&Mode=0). The check alone cannot establish regulatory compliance.

### 3 · “I didn't choose the insurance.” · 0:35

**On screen** — Switch to the phone. Use the disclosure above, then let the conversation play.

“Samjha explains each term aloud. Sunita answers in her own words. Listen for two different questions. What does the insurance cover? Who chose it?”

The [example loan](../specs/requirements.md#seed-loan) gives the actor these cues in order. She gets ₹38,600, pays ₹870 every Tuesday for 52 weeks, and repays ₹45,240 in total. Insurance clears the loan if she dies. The late penalty is ₹50 per missed week. Let the real prompts set the pace.

| Cue | Action and English caption |
|---|---|
| After the insurance choice question | **नहीं, मैंने बीमा नहीं चुना था।** “No, I didn't choose the insurance.” |
| **Loan needs a change** | Pause on **Release is locked**. Say “She declined the insurance. The branch has to change the offer.” |
| Acting as the branch | Select **Remove insurance and recheck**. Show ₹40,000 − ₹800 = **₹39,200**. The fee stays. |
| After the revised cash question | **मुझे उनतालीस हज़ार दो सौ रुपये मिलेंगे।** “I'll get ₹39,200.” |
| **Revised terms confirmed** | Select **Record demo release**. Wait for confirmation. “Her answer changed the cash in hand by ₹600. No funds moved.” |

If the check goes to review, show the actual outcome. Say “The system couldn't settle her answer, so a person needs to review it.” Use the labelled recording for the revision only if time allows.

### 4 · What counts as an answer? · 3:40

**On screen** — “Yes” → ask again · “I didn't choose the insurance” → hold the offer

“The voice model can't unlock the loan. On live numeric answers, two speech recognisers independently transcribe her words. If they disagree on the amount, the server asks again. Even a correct answer about coverage tells us nothing about her choice. A bare yes doesn't count as consent.”

Point to the choice and verdict in the transcript. Show recogniser readings only from a live run that actually displays them. The [grading rules](../specs/requirements.md#illustrative-signing-and-insurance-choice) also apply to the phone flow.

### 5 · Can the branch check what happened? · 4:05

**On screen** — Refusal → revision → new amount

“Each turn includes the previous turn's hash. The server seals the final hash with a key it keeps. A reviewer can detect an edited answer. That cannot prove who was speaking or whether she was under pressure.”

Show **Transcript** and its **verified** badge. That badge checks the chain. **Download the record** includes the server seal. Only if the [compliance view](../specs/split.md) passed rehearsal, open this check and change one word in a copy to show verification fail. If storage is in memory, say “A restart loses the server's copy.” Never pass off seeded rows as today's checks.

### 6 · Who pays? · 4:30

**On screen** — Proposed buyer · microfinance lender's compliance team · ₹100 per check

“We'd ask a lender to pilot this at signing. ₹100 a check is a [price we'd test](pitch-sources.md). No lender has agreed to it.”

### 7 · What remains unproven? · 4:43

**On screen** — No field trial · no lender integration · no real payout

“We haven't tested with real borrowers. We'd start by measuring missed refusals, unnecessary referrals and time per check in noisy meetings. The question we'd ask Sunita is simple. Did the offer change when you said no?”

## Recording script

Use the lines above for a shorter cut. The [Round 2 walkthrough](https://youtu.be/a8tjQftM6BY) description and chapters identify a recorded Bhojpuri **Hard case**. Replace that sequence with a fresh Hindi **Insurance refusal** run. Keep the mode label throughout and subtitle the Hindi in English. Leave the question and answer together at normal speed.

| Target | Picture and sound |
|---|---|
| 0:00–0:20 | Show the thumbprint and deductions, then the date and RBI citation. Read the opening question and the rule. |
| 0:20–1:30 | Show the loan and mode. Play the cash and coverage turns. Caption the cut **Other terms omitted for time**. Keep the choice, lock, branch action and revised answer in order, with app audio alone. |
| 1:30–1:50 | Freeze on the refusal. Read slide 4 over the two example verdicts. |
| 1:50–2:10 | Show the same transcript and verification badge. Explain the seal and its limits. |
| 2:10–2:35 | Read slides 6 and 7. Hold on **₹38,600 → ₹39,200** with the demonstration label. |

The [Round 2 deck](https://claude.ai/artifact/7NYcXEEAFbgYeGtupN79hD) returned HTTP 403 during preparation. Only the walkthrough's public description and chapter list were inspected. The team has an editable finale deck and a fresh keyless recording to rehearse with.

## Questions for the opening briefing

Team-provided organiser guidance allows local or hosted demos, does not require Docker Compose and sets a five-hour build window. The keynote covers deliverables. The [public FAQ](https://hackos.scaler.com/wispr/) lists Discord and wispr.support@scaler.com. It gives no presentation length or finale submission checklist.

> Hi, we're Team Miruku. How long do we have for the mentor demo and jury pitch, and does that include Q&A? Which files or links are required, in what format, where and by what time? May we use a clearly labelled recorded fallback if the live demo fails?
