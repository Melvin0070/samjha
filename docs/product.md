# Samjha: the full product

This is the whole product, from the lender's loan products to a helpline she can use for the life of the loan. It is the reference for scope. Each stage says what runs in this repository today and what is planned.

- What is built and how it is tested: `specs/requirements.md` (R- IDs).
- What is planned, in testable form: the "Planned" section of the same file (P- IDs).
- How the planned parts attach to the code: `specs/design.md`, "Planned components".
- Order of work: `specs/tasks.md`.
- Source for every figure below: `docs/pitch-sources.md`.

## One line

Samjha is a voice check at the moment a loan is signed. She says each term back in her own words, and says whether she chose each add-on. The loan is released only when she has done both and the check shows the voice was hers. Afterwards, the same voice is her helpline.

The first user is a woman in a microfinance group in Bihar. The same check runs on any loan, because every loan is read as the same nine kinds of fact (see "Any loan, the same check").

## The problem: one thumbprint, three failures

A woman in a joint-liability group in Bihar hears a two-page Key Facts Statement read out in three minutes, then presses her thumb on a page she cannot read. That one thumbprint is taken as proof of three different things, and it proves none of them.

1. **She understood the loan.** Since 1 October 2024, RBI has required the Key Facts Statement to be given in a language she understands, with an acknowledgement that she understood it. In the MFIN–NCAER 2026 survey of 10,342 borrowers, 98.5% knew their instalment, but only 1.5% knew the all-inclusive rate. 20% could recall the fee, and more than 29% did not know what their insurance covers. In Bihar, 58.2% of borrowers cannot read or write.
2. **She chose what was sold with it.** 84.4% of microfinance borrowers carry loan-linked insurance. From 1 January 2027, RBI counts two things as mis-selling: a sale made without her explicit consent, and compulsory bundling. A lender must then check back within 30 days, through a team that does not sell, and refund in full once mis-selling is established (RBI/2026-27/123, paras 6(9A), 101Y, 101Z). The same rule counts a sale that does not suit her as mis-selling even when she consented, and bars paying for an add-on out of her loan without her explicit consent (para 101W). Consent for add-ons is not new for microfinance: RBI has required "full consent" for them since 2022. In November 2026, RBI's Deputy Governor called pseudo consent "a mere compliance formality".
3. **It was her, and she can get help later.** Nothing at signing shows that the borrower was present and answered for herself. After the loan, 62.8% of Bihar's borrowers do not know how to complain. The industry helpline had 8 staff for 2.84 lakh calls in FY25, and none of its 12 languages is Bhojpuri or Maithili. RBI's Ombudsman rejects a complaint as "first resort" when she has no proof she complained to the lender first. Only 17 of 10,342 surveyed borrowers had received an insurance claim, even though group death claims that are filed are settled for 99.68% of lives. The gap is in filing, not in paying.

## Who it is for

| Who | What they need | What Samjha gives them |
|---|---|---|
| **Borrower.** A woman aged 25–55 in a joint-liability group in Bihar or eastern UP. She speaks Bhojpuri, Maithili or Hindi and often cannot read. | To know what she is signing, to take only what she needs, to refuse what she did not choose, and to get help later in her own language. | A check she can pass by voice alone, a loan that can change before she signs, and a helpline that acts for her. |
| **Field officer.** Disburses to about 20 women at a group meeting. | A check that does not slow the meeting or make him look like a suspect. | One phone hand-over per borrower, aiming at under 5 minutes. Failures go to a branch person, not back to him. |
| **Lender compliance** (the buyer). | Evidence under the KFS rule, and a pre-signing answer to the 2027 mis-selling rule. | A sealed record beside her signature, and consent results reported as patterns by branch. |
| **Non-sales check-back team and grievance desk.** | A way to reach her, and complaints that arrive complete. | The answers from a private call to her own number, and helpline cases with a reference number and a 30-day date. |

Other borrowers and settings are covered under "Other settings". They use the same check and do not change who the first user is.

## Any loan, the same check *(planned)*

Samjha does not know loan types. It knows nine kinds of fact, and every clause in any loan document is one of them. The kind decides how a fact is spoken, what question is asked and how the answer is graded.

| Kind of fact | Example | How it is graded |
|---|---|---|
| Amount | Cash in hand, a fee | Number parser, exact |
| Schedule | ₹870 every Tuesday, 52 times | Number parser, figure and day |
| Cost in rupees | She returns ₹6,640 more than she gets | Number parser |
| If-then | Miss a week and pay ₹50 more | A scenario question, answered with a figure or in her words |
| Choice | Insurance: chosen or not | Consent rules |
| Others who owe | Guarantor, group, co-borrower | Meaning check, and a short check of that person |
| What she can lose | Gold, land, a vehicle, the house | Meaning check |
| What can change later | A floating rate, a renewal, a top-up of pledged gold | Meaning check |
| Her rights | Cooling-off, closing early, complaint, insurance claim | Meaning check |

- **A fixed floor.** Six facts are always asked: cash in hand, instalment and day, number of instalments, total repayment, insurance cover, and late penalty. They are Samjha's floor, drawn from RBI's Key Facts Statement. RBI's statement also carries the all-inclusive rate, which Samjha speaks as a cost in rupees because 1.5% of borrowers know the percentage. No lender can remove the floor.
- **Modules by product.** A gold loan adds what happens to her gold. A crop loan adds the yearly renewal. A floating-rate loan adds that the instalment can rise.
- **Triggers from her case.** A guarantor, a top-up or an add-on each bring their own facts.
- **A cap.** At most ten facts are asked back. Every other approved clause can be answered when she asks.
- **Where the loan comes from.** The lender's loan system, an uploaded Key Facts Statement, or a photo of a paper letter. AI drafts the lines from the documents, and compliance approves them once per product version. Figures come from the loan system, never from a scan.
- **A sum check.** Cash in hand must equal the principal less deductions, and the total must equal the instalment times the count. A loan that fails this never starts a check.
- **Scenario questions.** An if-then fact is asked as a case to work out, such as "you miss two weeks, how much penalty is that in all?" A memorised line does not answer it.
- **Why, and why not.** She is asked the reason behind a figure ("the loan is ₹40,000, so why do you get less?") and is given a wrong demand to refuse ("someone asks ₹200 for one missed week; do you give it, and why not?"). Planned, as the case questions are. Today's check asks her only to say each term back.
- **Her mistake picks the explanation.** If she says she will get the full ₹40,000, Samjha explains what is cut, with an everyday example, and asks about a different case. Planned: today it explains the term in other words and asks the same question.

| Loan | What is added to the floor |
|---|---|
| Microfinance group | Group liability where it applies, insurance choice |
| Self-help group | The group's bank loan, and the internal loan to a member |
| Gold | Valuation, auction, repayment in one sum, return of the gold |
| Crop loan (Kisan Credit Card) | The revolving limit, yearly renewal, crop insurance deduction |
| Small business | Months before repayment starts, floating rate, guarantee fee |
| Vehicle or tractor | Repossession, insurance |
| Home or property | Rate reset, a longer term, the mortgage |
| Education | Interest while studying, the parent as co-borrower |
| Loan app or "zero-cost" instalments | The real cost, the automatic debit, the bounce charge |
| Top-up, restructure, settlement | Only the facts that changed |

**Built today:** two seeded microfinance loans that the whole check reads as data (`src/core/loan.ts`), with the six facts fixed in code.

## The flow, stage by stage

### 0. The lender loads its products *(planned)*

Nobody types a loan in. Samjha takes the terms from wherever they already are, and claims less the weaker that source is.

| Where the terms are | How Samjha gets them | What the record can say |
|---|---|---|
| The lender's loan system (a bank, a microfinance lender, a loan app) | Pulled. The product's terms once, and each borrower's sanctioned loan when it is sanctioned. Staff pick a borrower and a loan. | Terms from the lender's system. Release is locked to them. |
| A paper or file only (a small lender, a cooperative, a gold loan shop) | The Key Facts Statement or sanction letter is uploaded or photographed. Samjha reads the figures and a named person at the lender confirms them. | Terms from a document, confirmed by that person. |
| Nowhere in writing (a moneylender, a loan between group members) | She or the group says the terms. Samjha says them back and states the cost in rupees. | Unverified. Never a release. |

Once per product, each clause is given one of the nine kinds, AI drafts a teach-back question for it, and compliance approves the set. Lines that are not approved are never spoken. A question the approved set cannot answer still gets "ask the branch".

What can go wrong with loaded terms:

| What happens | What Samjha does |
|---|---|
| The figures do not add up, or one of the six terms is missing | The check does not start. The lender sees why. She is told only that the lender has to fix its paperwork. |
| The loan has a clause nobody has approved a line for | It is not spoken. If it is a kind that must be asked, the loan waits for approval. |
| The terms change between her check and the payout | The release stays locked. Only the changed terms are asked again. |
| The lender's system or the network is down at the meeting | The phone already holds that day's loans and lines, fetched before the meeting. A loan that was never fetched cannot be checked that day. |
| The paper in her hand differs from what Samjha read out | The check pauses and compliance sees the mismatch. It is not her failure. |
| Her other loans are wrong or incomplete | They come from the lender's records and the credit report it already holds. A loan she names that is missing is recorded as her statement; one she disputes pauses the check. |

### 1. She says what she needs *(planned)*

At the application visit, before the loan is sanctioned and before anyone has checked who she is, Samjha asks four open questions: what the loan is for, how much she needs, who will use the money, and who will repay it. She answers through a headset, a few steps from the group, so neighbours and the officer do not hear. Her answers are kept in her words. When the money is to repay another loan, the record says so. A new borrower starts here.

If the lender then turns the loan down, no check runs. Her line tells her the decision is the lender's and that she may ask the branch why.

Samjha explains the product in plain speech and gives no advice on whether to borrow.

### 2. The lender checks who she is and sanctions the loan *(the lender's own process)*

Samjha never does the identity check itself. The lender passes in a photo reference from its own check, the final terms, the add-ons, anyone else who owes, and the total of her existing instalments across lenders.

### 3. She says each term back, then says whether she chose each add-on *(terms and illustrative insurance flow built; broader workflow planned)*

Lenders already train the group and have a branch manager test it before the loan is sanctioned. That is industry practice, not an RBI rule. The test is of the group, on the product in general, before her final terms exist, and we found no source saying it is recorded. Samjha's check is of her alone, on her final terms, and it is recorded.

The officer hands her the phone and a wired headset, and she steps a few metres away. Samjha's voice is never on the loudspeaker. At a group meeting this check is built to finish in five minutes, so it holds only the steps below. In order:

1. She is told what is recorded, why, who can hear it and how long it is kept, and says yes or no. She is asked about the camera, and whether Samjha may call her later.
2. Samjha speaks each fact in her language and asks an open question. She answers in her own words. Two recognisers from different vendors and a deterministic number parser decide the result. The voice model never decides. If she is wrong or unsure, Samjha explains it another way and asks again. A prompted answer is voided and flagged.
3. For each add-on, she first says back what it is, as she does today for insurance. Then she is asked whether she chose it, with an open question such as "Yeh bima aapne khud chuna?" When its price is taken out of her loan, the question names the rupees deducted. When the lender requires the cover as a condition of the loan, Samjha says so, tells her she may buy it from any provider, and records the add-on as required, not as chosen.
4. When the sanctioned amount is more than she said she needs, Samjha says both figures and asks which she wants.
5. She hears her rights in one line: she can return the loan within three days at no cost, and her own line will answer her afterwards.

Facts beyond the six, the household total, and the short check for anyone else who owes are asked in the private check in stage 6, not at the meeting.

The check ends in one of six ways.

| Outcome | What happens |
|---|---|
| **Passed** | The loan can be released. |
| **Changed** | She wants less money or no add-on. The lender re-issues the terms, and only the changed facts are asked again. |
| **Declined by her** | The loan closes with no charge. The record says only that she declined. |
| **Not yet understood** | After three misses on one fact, a branch person explains and the check is booked again. |
| **Voided** | Coaching or an identity doubt. The session goes to branch review. |
| **Could not run** | No supported language, or a hearing or speech impairment. A person who does not sell explains the loan, and the record is marked lower assurance. |

**Built today:** the six terms, the re-explanation, the voiding of prompted answers, branch review after three misses (R-VOICE-*, R-GRADE-*, R-GUARD-*, R-FAIL-*). The insurance question, a refusal and the recheck after it work in a recorded conversation, on a phone call and on the live microphone with issued audio (R-CONSENT-8..10, R-OUT-9..10, R-VOICE-11, R-VOICE-12).

### 4. The loan unlocks when every term passes and it is provably her *(unlock built, identity planned)*

The loan is released only when every fact, and the consent for every add-on, has passed. The lender receives a sealed, hash-chained record of what she said, to keep as evidence beside her signature and not in place of it. The record says what it covers and that it waives none of her rights.

The camera is the main proof that she is the one speaking. The face comparison runs only under the lender's own identity rules: against the photo the lender already holds, as a video identity check does, or as Aadhaar face authentication through the lender's own licence. Samjha keeps the result and a hash, never an image or a template. RBI's digital lending rules bar a lender and its service providers from collecting or storing biometric data "unless allowed under extant statutory guidelines", and allow a lender's app one-time camera and microphone access on her phone for onboarding and identity checks only. Whether those rules reach a check run in person on the lender's device, and whether they allow this comparison, still needs a lawyer's reading.

How the voice is tied to her depends on what she has.

| Her case | How it is tied to her |
|---|---|
| The lender already knows her | Her face is matched to the lender's photo at moments the server picks. She repeats a random phrase. Her lips move with each answer. One voice answers throughout, and it is not the officer's enrolled voice. Her voice is compared only within the session and nothing from it is kept. |
| New, with Aadhaar | The lender runs its fingerprint or face check first. That photo becomes the reference, and the row above applies. |
| New, with no documents | Stage 1 and the explanation run. Nothing is released until the lender's own rules are met. |
| No camera, a refusal, or a veil | The lender's fingerprint check at payout, a missed call from her phone to tie her number to the check, and the private check in stage 6 becomes mandatory. |
| Alone on her own phone | A liveness check and the random phrase, and a person who does not sell speaks to her before release. |

- **A failed match goes to branch review** and never blocks her loan on its own. Face matching on cheap phones in poor light can fail older, darker-skinned women.
- **The payout goes only to an account verified in her name.** The officer cannot change it.
- **A borrower fronting for someone else passes every one of these checks,** because it is her. Only her answers in stage 1 and the private check in stage 6 can show it. Samjha records what she says and reminds her that she is the one who owes. It does not block the loan.

**Built today:** the unlock, server-side release checks, the sealed record, and demonstration marking (R-REL-*, R-REC-*).

### 5. She gets a voice receipt *(planned)*

She is given a number to call that speaks her own loan back to her: what she got, what she pays, when, and what she chose. A borrower with no phone gets a paper card with the number. The receipt is her copy of the record.

### 6. A private check inside a three-day free exit *(planned)*

A lender that uses Samjha must let her return the loan within three days of payout at no cost. Without that window a private check could change nothing, because microfinance loans are often paid out the same day. This is Samjha's condition, not a rule: RBI's only cooling-off period is one day, for digital loans. RBI does give her time before signing. The Key Facts Statement binds the lender for at least three working days while she decides, and Bihar's 2026 Act asks for disclosure 72 hours before payout. A statement handed over at the application visit puts her check after that time, not in the same minute.

Inside those three days Samjha calls her own number, away from the officer, from the lender's 1600-series number. A WhatsApp call is used only if she has granted call permission there. It first asks whether she can talk alone, and calls back later if she cannot. It states what her household will pay each week across all its loans and how many lenders it owes, and she says it back. It asks any fact left over from signing. Then it asks whether she still wants the loan, whether she wants less, whether anyone asked her for money, and whether the stated cash reached her.

Any answer other than a plain yes goes to the lender's team that does not sell. Samjha changes nothing itself. A borrower with no phone, or whose number on file is one she cannot use alone, is asked the same questions in person by someone from that team, away from the group and the officer. About half of women in Bihar have no phone of their own, so this is a main path and not an exception. The 30-day check-back under the 2027 rule stays with that team.

### 7. Her helpline acts *(answers built in the app; actions, and answers by phone, planned)*

For the life of the loan, she reaches the same voice by a phone call or a WhatsApp call that she starts. It knows her by her registered number and one question from her own record, never by a PIN, an OTP or a stored voice print. It answers from her own loan record and the lender's approved clauses, and nothing else: "agent ₹500 extra maang raha hai, sahi hai?"

It does more than answer. For each thing she needs, it opens a case with the right desk at the lender and follows it up:

- files a complaint with a reference number and a 30-day date, which is the proof the Ombudsman asks for;
- reports harassment by a recovery agent;
- checks whether an agent is authorised;
- checks whether a payment she made reached her loan;
- tells her what it costs to close the loan today, from the lender's own figure (RBI allows no prepayment penalty on a microfinance loan);
- starts an insurance claim after a death, which her named nominee can also do;
- flags repayment difficulty;
- answers a threat or a demand for money with a line the lender's compliance has approved, and files it;
- books a callback from a human.

| Her need | Where the case goes |
|---|---|
| A question her record cannot answer | Branch manager |
| A complaint | Grievance desk, with a reference number and a 30-day date |
| Harassment by a recovery agent | Recovery-grievance desk |
| An insurance claim | Insurance desk |
| Trouble repaying | The person the lender names for it |

**A caller in crisis.** Reports from Bihar link several suicides to recovery pressure. When she speaks of harming herself or of being in danger, Samjha stops whatever it was doing, gives her the national mental health line (14416), and hands the call to a person at once. That call never reaches recovery staff.

A case never goes to the person it is about. Three days before a case is due, Samjha reminds the desk that holds it. When a person decides the case, Samjha tells her the decision. When the date passes with no decision, it tells her so and says she may now go to RBI's Ombudsman, with the reference number as her proof.

**Her own questions.** She can ask anything at any point. A model may pick which approved line answers, and never writes the answer. "Do I need the insurance to get the loan?" is answered from the product's own data. "Is there a better loan for me?" gets no recommendation: Samjha says back the need she stated, says a smaller amount is possible, and gives the cost in rupees of the lender's other products where they are loaded. "Has my loan been waived?" gets her balance and any waiver the lender has recorded, and no view on any campaign or promise.

**The contacts Samjha may start.** There are four: the private check in stage 6, a check when the lender changes her loan, news of a case she opened, and the closure message. She is asked at signing whether it may call her, and can withdraw that on her line. It starts no other contact.

When the lender changes her loan, by a top-up, a renewal or a restructure, only the changed facts are checked again before the change takes effect.

People decide every outcome. It says it is an AI, and it offers a human. It never asks for money or an OTP, never changes her loan, and never calls her about repayment. Bihar's 2026 Act counts "automated recovery systems" as agents, so this line must never become a collections line.

**Built today:** Ask Samjha in the app, answered from the record with no model writing the answer (R-ASK-*).

### 8. The loan closes *(planned)*

When the loan is repaid, her line tells her that nothing more is owed and that anything she pledged has been returned. It gives her a closure reference and date from the lender's system, which she can hear again whenever she calls. An offer of a new loan starts again at stage 1.

## When the check has to bend

| Case | What Samjha does |
|---|---|
| An urgent loan, such as for a hospital bill | Only the six-fact floor at signing. The rest is asked in the private check inside the three-day free exit. |
| No mobile signal at the meeting place | The phone plays the pre-recorded lines and records her answers. They are graded when signal returns, and the loan waits until then. A fact she missed is asked again live, and does not count against her. |
| The same product a second time | Only the changed facts, the add-on choice and the household total. The server picks some repeat borrowers for a full check. |
| Twenty women at one meeting | Facts common to the product are spoken once to the group. Each woman answers for her own figures alone. |
| She disputes a fact ("they said no fee") | The loan pauses and compliance sees that what she was told differs from the document. It does not count as a miss. |
| Samjha cannot answer her question and she says it matters | The lender must answer it before the loan is released. |
| Her husband answers for her, or she defers to him | He may listen. If he is the one deciding, he becomes a co-borrower and does his own check. |
| She cannot say large numbers | The instalment must be exact. A total of ₹10,000 or more passes when rounded to the nearest thousand. |
| She wants time | She can stop and pick up at the same fact within seven days. |
| Distress or pressure in the room | Samjha stops, and the private call follows. |

## Other settings

The lender-side check needs a lender that is regulated and can be made to pay for it. Where there is none, the same engine runs as a line she calls herself, and it never produces a release.

| Setting | What the rule asks today | What she misses | How the check changes | Who would run it |
|---|---|---|---|---|
| Bank or rural bank branch | The Key Facts Statement explained and acknowledged. Insurance charges shown separately. We found no rule that the guarantor's liability be explained to him. | Floating rate, guarantor, bundled insurance | A tablet at the desk, and the guarantor's own short check | The lender |
| Gold loan counter | Terms in her language. If she cannot read, they are explained before a witness who is not the lender's employee. She is present at the assay. | Auction, repayment in one sum | Adds what happens to her gold. The witness can be named in the record. | The lender |
| Loan app | The statement on screen, a cooling-off period of at least one day, payout only to her account | The real cost, the cooling-off period | A voice step before she signs on screen | The lender |
| Self-help group | Simple documents signed for the group. Nothing is asked of each member. | The group's bank loan, and loans the group makes to members | Office bearers say back the bank terms. Internal loans are spoken into a group record. | State livelihood missions |
| Chit fund | A written agreement stating the maximum discount and the organiser's commission (state law, not RBI) | The organiser's commission, the bid discount, paying on after winning | A check at joining and for each auction winner | Registered chit companies |
| Moneylender or pawnbroker | Registration, a receipt for every payment and a yearly statement (Bihar's 1974 Act), rarely followed | The yearly cost of "₹5 per ₹100 a month" | She calls her line, says the terms and hears the cost in rupees. The answer is marked unverified. | No lender; public or grant funded |

In every row the rule asks for disclosure and a signature. None asks anyone to test that she understood or chose. The clauses and how each was read are in `docs/pitch-sources.md`, "Rules by lending setting".

None of these is built. They are listed to show the reach of one engine, not as commitments.

## Built and planned at a glance

| Capability | Status | Where |
|---|---|---|
| Six-term spoken teach-back, Hindi, Bhojpuri and Maithili | Built | R-VOICE-*, R-GRADE-* |
| Two-recogniser agreement, server is the judge | Built | R-GUARD-1..4 |
| Voice model held to the server's lines, in browser and on server | Built | R-GUARD-5..8 |
| "Try to break it" page for mentors, same engine, releases nothing | Built | R-GUARD-11 |
| Coaching voids the attempt | Built (transcript heuristic) | R-FAIL-4, R-FAIL-8 |
| Sealed hash-chained record, server-checked release | Built. The selected store rejects repeat release requests | R-REC-*, R-REL-* |
| Shared store for the app and phone worker | Built with local memory or configured Upstash Redis | R-STORE-3, R-STORE-4 |
| Stored terminal app and phone records | Built. The record includes timing, channel, outcome and flags in a sealed summary | R-REC-3, R-REC-4 |
| Ask Samjha from her record | Built (in the app) | R-ASK-* |
| Keyless recorded conversations | Built | R-RUN-* |
| Landing page at `/` | Built: interactive signing preview and film; the app lives at `/demo` | R-VOICE-15 |
| Optional insurance choice after the six terms | Built for the synthetic signing demo; general add-on policy planned | R-CONSENT-8..10, P-CONSENT-* |
| Loan arithmetic check before session creation | Built | R-FACT-4 |
| Gold and bank loans as data through the same check, at most ten facts | Built in the app, with sealed clause results, separate compliance groups, and demonstration release once every required fact passes | R-FACT-13, R-FACT-14, R-REC-3, R-REL-2, R-COMP-7 |
| What-if, why and why-not questions and the cost in rupees in the signing check (opt-in, wording in draft) | Built | R-FACT-5, R-FACT-6, R-FACT-8..11 |
| The check on a phone call, by voice alone | Built. Inbound and outbound test calls passed the six terms. The signing question was heard on a real call, and refusal with a revised-amount callback is verified in simulation | R-TEL-* |
| Understanding questions and revised cost on a signing call | Built for the seed loan, verified in simulation in three languages. Native-speaker review and live timing remain. | R-TEL-32 |
| Production stage launcher and readiness check | Built | R-TEL-24 |
| Proof of release for the private call | Server verifies Sunita's sealed signing record against the winning release claim. Private call flow planned. | R-REL-7, P-CALL-2 |
| Simulated Hindi phone call with audio and timed turns | Built at `/demo` | R-TEL-28 |
| Hear the demonstration loan on a call in and request a person | Implemented with simulated carrier verification. Private questions planned. | R-TEL-29, R-TEL-30 |
| Any loan as nine kinds of fact | Planned | P-FACT-* |
| Review figures beside a synthetic sanction letter | Built as a demonstration draft with named confirmation and arithmetic validation. Photo extraction requires the stage officer code. | R-LOAD-15 |
| Terms pulled from the lender's system, read from a document, or spoken; AI-drafted questions approved by compliance | Planned | P-LOAD-* |
<<<<<<< HEAD
| Need, purpose and household total | Planned | P-NEED-* |
| Decline, insurance refusal, revision and one-term recheck | Built for the synthetic signing demo with named release refusals; broader outcomes planned | R-OUT-9..10, R-RUN-10, R-REL-6, P-OUT-* |
=======
| Need, purpose and household total | Partly built: amount at signing, affordability guard, shared core | R-NEED-2, R-NEED-4, R-NEED-5, R-NEED-7; P-NEED-1, P-NEED-3, P-NEED-6 |
| Decline, insurance refusal, revision and one-term recheck | Built for the synthetic signing demo; durable release and broader outcomes planned | R-OUT-9..10, R-RUN-10, P-OUT-* |
>>>>>>> d1128f8 (feat(check): amount at signing from her stated need, affordability guard, need clips (S9 part 2))
| Urgent, repeat and group checks | Planned | P-MODE-* |
| Borrower profile | Planned | P-PICK-* |
| Camera identity, officer enrolment, identity by case | Liveness (head turn, mouth opening) on the phone built (ADR 0012). Face not matched. Officer enrolment and identity by case planned | R-ID-15..18, P-ID-* |
| Payout lock and non-sales check-back | Planned | P-PAY-* |
| Voice receipt, private check and three-day free exit | Planned | P-CALL-* |
| Headset privacy at the meeting | Planned | P-PRIV-* |
| Checks with no signal | Built in the recorded check; offline miss rule and record flag planned | R-OFF-1, R-OFF-2, R-OFF-4, P-OFF-3, P-OFF-5 |
| Report an extra charge from a completed app check | Built for demonstrations with read-back, confirmation and a sealed case | R-HELP-21, R-HELP-22 |
| Helpline actions over phone and WhatsApp | Planned | P-HELP-* |
| Her own questions, with no advice, and waiver questions | Planned | P-ASK-5..8 |
| Human case decision and manually recorded check-back | Built for demonstrations. Decision playback tested with a simulated carrier | R-HELP-23, R-PAY-6 |
| Cases routed by kind, reminders to the desk, decisions told to her | Planned | P-HELP-14..17 |
| A caller in crisis, approved answers to threats, a closure reference | Planned | P-HELP-18..20 |
| Limits on the record, data kept in India, consent she can withdraw | Planned | P-SAFE-* |
| Android module inside the lender's field app | Planned for a pilot, not specified yet | ADR 0008 |
| Compliance view by branch and product, with seal verification | Built for demonstration records. Identity and similarity flags planned | R-COMP-2, R-COMP-6, R-COMP-7, P-COMP-* |

## Why voice is the product

She cannot read the statement or type, and the thumbprint is exactly where things go wrong. A tap or multiple-choice quiz can be guessed, or done by the officer for her. An explanation in her own words, in her own voice, cannot. Teach-back is the strongest comprehension check in consent research, and it only works by speaking. The consent question works the same way: "did you choose this?" asked openly and answered in her words, not a ticked box.

## Why now, and who pays

- **The KFS rule (October 2024)** already asks lenders for an acknowledgement that she understood. A thumbprint is weak evidence of that.
- **The microfinance rule (2022)** already asks for her full consent to any add-on, and bars a prepayment penalty.
- **The mis-selling rule (1 January 2027)** puts a 30-day non-sales check-back and full refunds on every NBFC, including NBFC-MFIs. Samjha moves that check to before she signs. A forced add-on that is caught before disbursal needs no refund. The rule also counts an unsuitable sale as mis-selling whatever she consented to, so the need she states in stage 1 is evidence a consent record alone cannot give.
- **State laws** in Karnataka (2025), Tamil Nadu (2025) and Bihar (2026) bring coercion offences and local-language signing rules.

The buyer is the lender's compliance function. The proposed price is ₹100 per check, which has not been tested with lenders.

## Who else, and what is hard to copy

Voice AI is already sold to Indian lenders. Going by the vendors' own pages, it is used for welcome calls after payout, instalment reminders and collection calls. Mahindra Finance reports over a crore such calls, and Fusion Finance runs a welcome-call bot after disbursal. All of it works for the lender, after the money has gone out. We found no product that tests what she understood before she signs. That finding rests on a search of vendor pages, not on a market study.

A vendor that already places these calls could add a quiz. It would still have to build four things:

- **A judge that is not a model.** Her answer is graded by two recognisers and a deterministic parser for Hindi, Bhojpuri and Maithili numbers. A wrong pass is the one failure a lender cannot afford, and a model grading its own conversation produces them.
- **A voice held to approved lines.** Every figure the voice says is checked against the server's lines, in the browser and by the server's own watch on the call.
- **Evidence an outsider can check.** A hash-chained record (built), with every attempt numbered and nothing deletable (planned).
- **Rules that cut against the lender's convenience** (planned, except the fixed six facts). A floor of six facts it cannot edit, cases that never reach the person they are about, and a line that never collects. A vendor paid for collections has the opposite incentive.

None of this is protected by law. The lead today is the eval sets that gate every change, and after a pilot it is recordings of real answers in these dialects, which nobody has.

## Where it runs

Samjha is a web app today, with a second process for phone calls. The phone in the check is the officer's, the grading is on the server, and a link opens it with no install. For a pilot the client becomes a thin Android module inside the lender's own field app. That module is needed for checks with no signal, for telling a headset from the loudspeaker, for a client that cannot be tampered with, and for Aadhaar's face check. The reasons are in `docs/adr/0008-web-app-now-android-module-for-a-pilot.md`.

## Unit cost

At list prices, a six-term check is about three minutes of her speech and four minutes of Samjha's:

| Setup | Cost per check |
|---|---|
| Live voice on `gpt-realtime-2.1` | about ₹39 |
| Live voice on its mini model | about ₹14 |
| No live voice model (recognisers and meaning check only) | about ₹4 |

The identity signals planned for the finale run on the phone and have no cloud cost (ADR 0012). For a pilot, a face match under the lender's own rules is budgeted at about ₹2 per check, from AWS list prices: six comparisons at about ₹0.53 and a liveness check at about ₹1.32. No such service is chosen. Matching the officer's voice would need a self-hosted model whose cost is not measured.

These are list prices for the prototype's providers, which process speech outside India. A check on a phone call uses no live voice model, so it costs about ₹4 in speech and meaning checks plus the line, at ₹0.38 per minute on Plivo's India price. That sum is an estimate, not a bill. WhatsApp calls that she starts are free to the business. The arithmetic is in `docs/pitch-sources.md`. The private call and a check with more than six facts are not costed yet.

At ₹100 a check, the mini model with the identity check costs about ₹16, which leaves about ₹84 before hosting in India, support and the staff the private check needs. None of those three is costed.

## Market

- **Portfolio.** ₹333K crore, 6.6 crore live borrowers and 10.3 crore active loans (CRIF, June 2026).
- **Bihar is the largest state market.** ₹53.3K crore (16%) and 1.5 crore active loans. UP is second at 12%.
- **Starting market.** Applying Bihar and UP's share to FY26 disbursements gives about 1.16 crore loans a year. That share-to-count step is our assumption.
- **In rupees.** At the proposed ₹100 a check, the starting market is about ₹116 crore a year, and every microfinance loan disbursed in India about ₹414 crore. Both are our arithmetic on a price no lender has agreed to.
- **Beyond microfinance.** Bank loans to self-help groups stood at about ₹3.33 lakh crore in March 2026, and registered chit funds at about ₹75,000 crore in 2022. Both figures come from secondary sources.

## Pilot: how we would know it worked

**Setup.** Six months, with one lender. 10 Samjha branches in two Bihar districts against 10 matched control branches, about 15,000 disbursements. At day 30, an unprompted call quizzes each borrower.

| Measure | Baseline | Target |
|---|---|---|
| Fee recalled | 20% | ≥ 80% |
| Cash in hand recalled | 84% | ≥ 98% |
| Insurance cover known | 71% | ≥ 90% |
| Missed instalments in the first 12 weeks | control branches | ≥ 20% fewer |
| Add-ons confirmed as her choice or flagged before disbursal | none today | every add-on |
| Loans changed or declined by her before signing | not recorded today | tracked, no target set |
| Knows how to complain at day 30 | 37.2% (Bihar) | tracked, no target set |
| Helpline complaints with a reference number and a human decision within 30 days | none today | every complaint |
| Time per borrower, from the start and end times in each record | — | under 5 minutes |
| Pass within two tries | — | 90% |

We will publish the repayment result even if it is flat.

## Risks and what stops them

| Risk | What stops it |
|---|---|
| **The record is used against her.** A lender answers a later complaint with "she said she understood". | The record covers the terms at signing and nothing else, and says so. It waives no right. She holds her own copy. This risk is not fully closed. |
| **A rubber stamp.** Understanding a loan is not the same as affording it, and a perfect teach-back could make a fifth loan look consented. | Samjha checks understanding only and says so. She says back her household's total, and can take less. The pilot publishes repayment results. Affordability stays with the lender's own 50%-of-household-income check. |
| **She repeats the words without understanding.** | Partly open today: an echo check stops a repeated line, but a repeated figure passes. Planned: what-if, why and why-not questions. The day-30 call measures what she kept. |
| **The lender re-runs a failed check until she passes, or drops a record.** | Every started check is numbered for that borrower and loan and cannot be deleted. Compliance sees how many checks each released loan took, and any gap in the numbers. |
| **Neighbours and the officer hear her answers.** | She uses a headset a few steps away. Purpose, household total and add-on choice are never asked on a loudspeaker. |
| **The lender tunes the check so everyone passes.** | The six-fact floor cannot be edited. The audio is kept. From 2027 RBI requires a lender's interfaces to be user-tested and audited for dark patterns, and the check is one of them. Compliance sees branches where pass rates or consent answers are close to identical. An outside auditor is still needed. |
| **The officer coaches her consent.** | The wording of each question varies between sessions, and the private call is away from him. Collusion between officer and borrower is not stopped. |
| **Bhojpuri and Maithili recognition at a noisy meeting is unproven.** | A misheard answer never blocks a loan on its own. Disagreement asks her again, and repeated failure goes to a branch person, never back to the officer. Our audio tests use synthetic speech, not recordings of rural speakers. |
| **The officer answers for her, or books a loan for someone absent.** | Coaching voiding (built). Camera identity with the officer enrolled, a payout lock, and the private call (planned). |
| **Face matching fails some women.** | The camera is open and refusable, with a fingerprint fallback. A failed match goes to review, never to an automatic block. |
| **Cameras and recordings of poor women.** | The camera is announced and can be refused. Samjha keeps no voice print or face template, only match results and hashes. The record is not used for collections, marketing or credit scoring. She can withdraw consent on her line. The tension remains. |
| **Her audio leaves India.** The prototype sends speech to a provider abroad. RBI's digital lending rules require data to be stored only on servers in India, and data processed abroad to be brought back within 24 hours. | A real borrower's audio, frames and record are processed and stored in India. A provider that cannot do this is used for demonstrations only. Hosting in India is not costed yet. |
| **Samjha counts as a lending service provider.** RBI's digital lending rules would then apply to it directly: no biometric data, data in India, and limits on microphone and camera use on her phone. | The check runs on the lender's device, keeps no face template or voice print, and plans storage in India. Whether a check at an in-person signing is digital lending at all is not settled, and needs a lawyer before a pilot. |
| **A lender's calls must follow telecom rules.** Calls about a loan belong on a 1600-series number the lender registers. | The finale uses an ordinary number, for demonstration calls to phones whose owners asked. A pilot needs the lender's number first. |
| **One phone carrier.** If Plivo is down there are no calls. | The carrier sits behind one adapter, and the same check runs in the app. A second carrier is not set up. |
| **Identity signals measured on the phone can be faked by a tampered browser.** | They can send a check to a person and can never clear one. A client that can prove it was not tampered with waits for the Android module. |
| **The field team reads consent results as policing.** | Results go to compliance as patterns by branch, not as reports on named staff. |
| **A caller in crisis reaches a machine.** | A fixed path: stop, give the crisis line, hand to a person. It is planned, not built, and spotting distress in Bhojpuri or Maithili speech is untested. |
| **She sees Samjha as the lender's tool.** Borrowers in Bihar call lenders "the new sahukars". | It acts for her first: a complaint with a reference number, a payment checked, a threat answered. It cannot earn trust by saying so. This risk stays open. |
| **Fraudsters imitate Samjha's calls.** Fake lenders already collect "processing fees" from women in Bihar. | Samjha never asks for money, a PIN or an OTP, calls only from the lender's 1600-series number, and tells her so at signing. |
| **Forged identity papers.** One Bihar borrower held four Aadhaar cards with a lowered age. | Samjha does not check identity and its record does not claim to. It shows only that the person the lender identified answered for herself. |
| **The helpline is turned into a collections line.** | It never calls about repayment, never asks for money or an OTP, and only routes her requests to people. |
| **The voice model says a figure that is not in her loan.** | Every figure is checked against the server's lines, in the browser and on the server (built). |
| **AI misreads a loan document.** | Compliance approves every line, figures come from the loan system, and the sum check rejects a loan that does not add up. |
| **The check is too slow for a group meeting.** | The signing check is capped at five minutes: six facts, the add-on choice and one amount question. The rest moves to the application visit and the private check. The time is not measured yet. Each record will hold its start and end time so that it is. |
| **The private check needs staff.** About half of Bihar's women have no phone of their own, so a person who does not sell must see them. | Counted as a cost of the product, not hidden. The pilot measures how many checks need a person. |

## Not in scope

Affordability or credit decisions, the identity check itself, advice on whether to borrow, loan origination, payments and disbursement rails, collections of any kind, and a general-purpose chatbot.
