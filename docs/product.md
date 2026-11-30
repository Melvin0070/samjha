# Samjha: the full product

This is the whole product, from the lender's loan products to a helpline she can use for the life of the loan. It is the reference for scope. Each stage says what runs in this repository today and what is planned.

- What is built and how it is tested: `specs/requirements.md` (R- IDs).
- What is planned, in testable form: the "Planned" section of the same file (P- IDs).
- How the planned parts attach to the code: `specs/design.md`, "Planned components".
- Order of work: `specs/tasks.md`.
- Source for every figure below: `docs/pitch-sources.md`.

## One line

Samjha is a voice check at the moment a microfinance loan is signed. She says each term back in her own words, and says whether she chose each add-on. The loan is released only when she has done both and the check shows the voice was hers. Afterwards, the same voice is her helpline.

## The problem: one thumbprint, three failures

A woman in a joint-liability group in Bihar hears a two-page Key Facts Statement read out in three minutes, then presses her thumb on a page she cannot read. That one thumbprint is taken as proof of three different things, and it proves none of them.

1. **She understood the loan.** Since 1 October 2024, RBI has required the Key Facts Statement to be given in a language she understands, with an acknowledgement that she understood it. In the MFIN–NCAER 2026 survey of 10,342 borrowers, 98.5% knew their instalment, but only 1.5% knew the all-inclusive rate. 20% could recall the fee, and more than 29% did not know what their insurance covers. In Bihar, 58.2% of borrowers cannot read or write.
2. **She chose what was sold with it.** 84.4% of microfinance borrowers carry loan-linked insurance. From 1 January 2027, RBI counts two things as mis-selling: a sale made without her explicit consent, and compulsory bundling. A lender must then check back within 30 days, through a team that does not sell, and refund in full once mis-selling is established (RBI/2026-27/123, paras 6(9A), 101Y, 101Z). In November 2026, RBI's Deputy Governor called pseudo consent "a mere compliance formality".
3. **It was her, and she can get help later.** Nothing at signing shows that the borrower was present and answered for herself. After the loan, 62.8% of Bihar's borrowers do not know how to complain. The industry helpline had 8 staff for 2.84 lakh calls in FY25, and none of its 12 languages is Bhojpuri or Maithili. RBI's Ombudsman rejects a complaint as "first resort" when she has no proof she complained to the lender first. Only 17 of 10,342 surveyed borrowers had received an insurance claim, even though group death claims that are filed are settled for 99.68% of lives. The gap is in filing, not in paying.

## Who it is for

| Who | What they need | What Samjha gives them |
|---|---|---|
| **Borrower.** A woman aged 25–55 in a joint-liability group in Bihar or eastern UP. She speaks Bhojpuri, Maithili or Hindi and often cannot read. | To know what she is signing, to refuse what she did not choose, and to get help later in her own language. | A check she can pass by voice alone, and a helpline that acts for her. |
| **Field officer.** Disburses to about 20 women at a group meeting. | A check that does not slow the meeting or make him look like a suspect. | One phone hand-over per borrower, aiming at under 5 minutes. Failures go to a branch person, not back to him. |
| **Lender compliance** (the buyer). | Evidence under the KFS rule, and a pre-signing answer to the 2027 mis-selling rule. | A sealed record beside her signature, and consent results reported as patterns by branch. |
| **Non-sales check-back team and grievance desk.** | A way to reach her, and complaints that arrive complete. | A check-back call to her own number, and helpline cases with a reference number and a 30-day date. |

## The flow, stage by stage

### 1. The lender loads its products *(planned)*

The lender loads the Key Facts and clauses for each loan product, along with its add-ons. AI drafts a teach-back question for each clause, and compliance approves the set once per product. RBI's six Key Facts are a floor that no lender can remove: cash in hand, instalment and day, number of weeks, total repayment, insurance cover, and late penalty. Lines that are not approved are never spoken. A question the approved set cannot answer still gets "ask the branch".

**Built today:** two seeded loans that the whole check reads as data (`src/core/loan.ts`).

### 2. The officer picks the loan and the borrower *(partly built)*

The officer picks a product, the borrower and her language. The borrower's profile is minimal: her name, her language and her active loans. A new borrower needs only her name and language.

**Built today:** picking the loan and the language.

### 3. She says each term back, then says whether she chose each add-on *(terms built, consent planned)*

The officer hands her the phone. Samjha speaks each fact in her language and asks an open question. She answers in her own words. Two recognisers from different vendors and a deterministic number parser decide the result. The voice model never decides. If she is wrong or unsure, Samjha explains it another way and asks again. A prompted answer is voided and flagged.

For each add-on, she first says back what it is, as she does today for insurance. Then she is asked whether she chose it, with an open question such as "Yeh bima aapne khud chuna?" An add-on she did not choose is not released with the loan. The branch either removes it or asks her again in a fresh session. Consent results reach compliance as patterns by branch, not as reports on named staff.

**Built today:** the six terms, the re-explanation, the voiding of prompted answers, branch review after three misses (R-VOICE-*, R-GRADE-*, R-GUARD-*, R-FAIL-*).

### 4. The loan unlocks when every term passes and it is provably her *(unlock built, identity planned)*

The loan is released only when all six terms, and the consent for every add-on, have passed. The lender receives a sealed, hash-chained record of what she said, to keep as evidence beside her signature and not in place of it.

Planned identity checks:

- **An open camera, which she is told about and can refuse.** At moments the server picks, it matches her face to the KYC photo the lender already holds, as RBI's video KYC does. It checks that her lips move with each answer. Once per session she repeats a random phrase, so a recording cannot pass.
- **The officer is enrolled.** His face and voice are on file. If he answers for her, the attempt is voided.
- **If she refuses the camera,** the fallback is the fingerprint e-KYC that lenders already run.
- **A failed match goes to branch review** and never blocks her loan on its own. Face matching on cheap phones in poor light can fail older, darker-skinned women.
- **The payout goes only to an account verified in her name.** The officer cannot change it.
- **A non-sales team calls her own number** within 30 days, to catch loans she never took and add-ons she did not choose.

**Built today:** the unlock, server-side release checks, the sealed record, and demonstration marking (R-REL-*, R-REC-*).

### 5. Her helpline acts *(answers built in the app, actions and phone line planned)*

For the life of the loan, she reaches the same voice by a phone call or a WhatsApp call. It answers from her own loan record and nothing else: "agent ₹500 extra maang raha hai, sahi hai?" Then it routes what she needs to a person:

- files a complaint with a reference number and a 30-day date, which is the proof the Ombudsman asks for;
- reports harassment by a recovery agent;
- checks whether an agent is authorised;
- starts an insurance claim after a death;
- flags repayment difficulty;
- books a callback from a human.

People decide every outcome. It says it is an AI, and it offers a human. It never asks for money or an OTP, never changes her loan, and never calls her about repayment. Bihar's 2026 Act counts "automated recovery systems" as agents, so this line must never become a collections line.

**Built today:** Ask Samjha in the app, answered from the record with no model writing the answer (R-ASK-*).

## Built and planned at a glance

| Capability | Status | Where |
|---|---|---|
| Six-term spoken teach-back, Hindi, Bhojpuri and Maithili | Built | R-VOICE-*, R-GRADE-* |
| Two-recogniser agreement, server is the judge | Built | R-GUARD-1..4 |
| Voice model held to the server's lines, in browser and on server | Built | R-GUARD-5..8 |
| Coaching voids the attempt | Built (transcript heuristic) | R-FAIL-4, R-FAIL-8 |
| Sealed hash-chained record, server-checked release | Built | R-REC-*, R-REL-* |
| Ask Samjha from her record | Built (in the app) | R-ASK-* |
| Keyless recorded conversations | Built | R-RUN-* |
| Lender product import and AI-drafted questions approved by compliance | Planned | P-LOAD-* |
| Borrower profile | Planned | P-PICK-* |
| Add-on consent question | Planned, next | P-CONSENT-* |
| Camera identity, lip sync, officer enrolment | Planned | P-ID-* |
| Payout lock and non-sales check-back | Planned | P-PAY-* |
| Helpline actions over phone and WhatsApp | Planned | P-HELP-* |
| Compliance view by branch | Planned | P-COMP-* |

## Why voice is the product

She cannot read the statement or type, and the thumbprint is exactly where things go wrong. A tap or multiple-choice quiz can be guessed, or done by the officer for her. An explanation in her own words, in her own voice, cannot. Teach-back is the strongest comprehension check in consent research, and it only works by speaking. The consent question works the same way: "did you choose this?" asked openly and answered in her words, not a ticked box.

## Why now, and who pays

- **The KFS rule (October 2024)** already asks lenders for an acknowledgement that she understood. A thumbprint is weak evidence of that.
- **The mis-selling rule (1 January 2027)** puts a 30-day non-sales check-back and full refunds on every NBFC, including NBFC-MFIs. Samjha moves that check to before she signs. A forced add-on that is caught before disbursal needs no refund.
- **State laws** in Karnataka (2025), Tamil Nadu (2025) and Bihar (2026) bring coercion offences and local-language signing rules.

The buyer is the lender's compliance function. The proposed price is ₹100 per check, which has not been tested with lenders.

## Unit cost

At list prices, a six-term check is about three minutes of her speech and four minutes of Samjha's:

| Setup | Cost per check |
|---|---|
| Live voice on `gpt-realtime-2.1` | about ₹39 |
| Live voice on its mini model | about ₹14 |
| No live voice model (recognisers and meaning check only) | about ₹4 |

The planned identity check adds about ₹2 per check. That covers six face comparisons on AWS Rekognition, about ₹0.53, and an optional Face Liveness check, about ₹1.32. Lip sync and the officer voice match run on self-hosted open-source models, because the cloud voice-ID services were withdrawn in 2025–26. Their compute cost is not measured yet.

A three-minute helpline call costs about ₹14. A phone line over SIP (for example Plivo, ₹0.38 per minute in India) adds little. WhatsApp calls that she starts are free to the business. The arithmetic is in `docs/pitch-sources.md`.

## Market

- **Portfolio.** ₹333K crore, 6.6 crore live borrowers and 10.3 crore active loans (CRIF, June 2026).
- **Bihar is the largest state market.** ₹53.3K crore (16%) and 1.5 crore active loans. UP is second at 12%.
- **Starting market.** Applying Bihar and UP's share to FY26 disbursements gives about 1.16 crore loans a year. That share-to-count step is our assumption.

## Pilot: how we would know it worked

**Setup.** Six months, with one lender. 10 Samjha branches in two Bihar districts against 10 matched control branches, about 15,000 disbursements. At day 30, an unprompted call quizzes each borrower.

| Measure | Baseline | Target |
|---|---|---|
| Fee recalled | 20% | ≥ 80% |
| Cash in hand recalled | 84% | ≥ 98% |
| Insurance cover known | 71% | ≥ 90% |
| Missed instalments in the first 12 weeks | control branches | ≥ 20% fewer |
| Add-ons confirmed as her choice or flagged before disbursal | none today | every add-on |
| Knows how to complain at day 30 | 37.2% (Bihar) | tracked, no target set |
| Helpline complaints with a reference number and a human decision within 30 days | none today | every complaint |
| Time per borrower | — | under 5 minutes |
| Pass within two tries | — | 90% |

We will publish the repayment result even if it is flat.

## Risks and what stops them

| Risk | What stops it |
|---|---|
| **A rubber stamp.** Understanding a loan is not the same as affording it, and a perfect teach-back could make a fifth loan look consented. | Samjha checks understanding only and says so. The pilot publishes repayment results. Affordability stays with the lender's own 50%-of-household-income check. |
| **Bhojpuri and Maithili recognition at a noisy meeting is unproven.** | A misheard answer never blocks a loan on its own. Disagreement asks her again, and repeated failure goes to a branch person, never back to the officer. |
| **The officer answers for her, or books a loan for someone absent.** | Coaching voiding (built). Camera identity with the officer enrolled, a payout lock and a non-sales check-back (planned). |
| **Face matching fails some women.** | The camera is open and refusable, with an e-KYC fallback. A failed match goes to review, never to an automatic block. |
| **The field team reads consent results as policing.** | Results go to compliance as patterns by branch, not as reports on named staff. |
| **The helpline is turned into a collections line.** | It never calls about repayment, never asks for money or an OTP, and only routes her requests to people. |
| **The voice model says a figure that is not in her loan.** | Every figure is checked against the server's lines, in the browser and on the server (built). |

## Not in scope

Affordability or credit decisions, loan origination, payments and disbursement rails, collections of any kind, and a general-purpose chatbot.
