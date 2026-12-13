# Pitch deck sources

Every figure in the Round 2 deck, with where it comes from. Checked 29 Nov 2026. "Derived" means our arithmetic on the source's own numbers.

## Problem (MFIN-NCAER borrower study, Apr 2026)

https://ncaer.org/wp-content/uploads/2026/04/MFIN-NCAER_Study_2026.pdf. 10,342 borrowers in 10 states, 50 districts and 19 lenders.

| Claim | Figure | Page |
|---|---|---|
| Knew the all-inclusive rate on their Key Facts Statement | 1.5% | p.12 |
| Knew their instalment | 98.5% | p.12 |
| Could recall the fee amount | 20% (over half knew a fee was charged) | p.12 |
| Could recall cash actually received | 84.3% | p.11 |
| Did not know insurance benefits | "more than 29%" | p.13 |
| Bihar borrowers who cannot read or write | 58.2% (UP 48.9%, all states 28.9%) | p.27 |
| Training effect | 5.8 pp more likely to show high product literacy (a regression effect, not "points") | p.12 |

## Regulation

- RBI KFS circular RBI/2024-25/18, 15 Apr 2024: the KFS must be in a language the borrower understands, and "an acknowledgement shall be obtained that he/she has understood the same". Applies to new retail and MSME loans from 1 Oct 2024. https://rbi.org.in/Scripts/NotificationUser.aspx?Id=12663&Mode=0
- The same text is restated in RBI/DOR/2025-26/362, 28 Nov 2025, para 29(1). https://www.rbi.org.in/Scripts/NotificationUser.aspx?Id=12942
- RBI stopped four NBFCs from lending (Asirvad, Arohan, DMI, Navi), PR 2024-2025/1323, 17 Oct 2024. All four were later lifted. https://rbi.org.in/Scripts/BS_PressReleaseDisplay.aspx?prid=58921
- Karnataka Act 15 of 2025: https://prsindia.org/files/bills_acts/acts_states/karnataka/2025/Act15of2025KA.pdf
- Tamil Nadu Act 40 of 2025: https://prsindia.org/files/bills_acts/acts_states/tamil-nadu/2025/Act40of2025TN.pdf
- Bihar Act 11 of 2026: passed 26 Feb 2026, assent 3 May 2026. It starts on a date the state notifies, and we found no notification. https://prsindia.org/files/bills_acts/acts_states/bihar/2026/Act11of2026BR.pdf
- Video KYC (V-CIP) records audio and video and counts as face-to-face (RBI KYC Master Direction, 2021 amendment). SEBI circular 2017/108 requires brokers to record phone orders.

## Market

- CRIF MicroLend, Jun 2026: https://www.crifhighmark.com/media/7364/microlend-quarterly-report-august-2026.pdf
  - Portfolio ₹333K Cr, 6.6 Cr live borrowers, 10.3 Cr active loans.
  - Bihar is #1: ₹53.3K Cr (16%), 1.5 Cr active loans. UP is #2 (12%).
  - Lender split: NBFC-MFI 44.0%, banks 25.4%, SFBs 15.8%, NBFCs 13.0%.
- FY26 disbursements: about 4.14 Cr loans, derived by summing CRIF's four quarterly counts.
- Sa-Dhan Bharat Microfinance Report 2025 (https://www.sa-dhan.net/BMR/2025/): 80% rural clients, 2.09 lakh field staff, 190 borrowers per staff, NBFC-MFI cost per borrower ₹7,628, SHGs with loans outstanding 84.94 lakh (₹3.04 lakh Cr).
- Bihar plus UP at 28% of the portfolio is applied to loan counts, which gives about 1.16 Cr loans a year. That share-to-count step is our assumption.
- NFHS-5 Bihar: 51% of women have a phone they use themselves, and 49% of those can read an SMS. https://dhsprogram.com/pubs/pdf/FR374/FR374_Bihar.pdf
- GSMA Mobile Gender Gap 2025: 36% of Indian women own a smartphone. https://www.gsma.com/wp-content/uploads/2025/12/The-Mobile-Gender-Gap-Report-2025.pdf

## Costs (list prices, ₹88 = $1)

- OpenAI gpt-realtime-2.1 audio: $32 in / $64 out per 1M tokens. Audio is 600 input and 1,200 output tokens per minute. gpt-transcribe is $0.0045/min. gpt-5-mini is $0.25 / $2 per 1M tokens. https://developers.openai.com/api/docs/pricing
- Sarvam: STT ₹0.49/min; Bulbul v4 Flash ₹20 per 10k characters; no Bhojpuri in any model; Saaras v4 includes Maithili. https://www.sarvam.ai/api-pricing
- Plivo India: ₹0.38/min. https://www.plivo.com/voice/pricing/in/
- Six-term check (3 min of her speech, 4 min of the agent's):
  - Realtime model: about $0.40.
  - Two speech recognisers: about $0.03.
  - Meaning check: about $0.01.
  - Total: about ₹39.
  - On the mini model: about ₹14.
  - Without a live voice model: about ₹4 (recognisers plus meaning check).
- Three-minute helpline call: about ₹14.
- The ₹100 price per check is our proposal. It has not been tested with lenders.

## Our own figures

- `evals/scorecard.md`: grading 264/264, guard 49/49, numbers 293/293, red team 105/105.
- `evals/audio-scorecard.md`: 72 synthetic-speech clips, 88.9% got the same verdict as their script, no wrong passes, Maithili 79.2%.
- Pilot design and targets come from `samjha-activity3-impact.md`.

## Unverified, so kept off the slides

Eastern UP split, sector-wide share of women borrowers, write-off totals, whether Bhashini is free and covers Maithili, IRDAI pre-issuance verification calls, Perdix client count (press only, labelled as such on the slide).

## Mis-selling and coercion at signing (researched 30 Nov 2026)

- RBI (NBFC – Responsible Business Conduct) Second Amendment Directions, 2026. RBI/2026-27/123, 15 Jun 2026, in force from 1 Jan 2027 (para 3(2)). https://www.rbi.org.in/Scripts/NotificationUser.aspx?Id=13493&Mode=0. NBFC-MFIs are not excluded from scope. Banks have parallel directions (Id=13485, paras 85U–85Z).
  - Para 6(9A) defines mis-selling. It covers sale "without customer's explicit consent" and "compulsory bundling".
  - Para 101V: no compulsory bundling of third-party products. Insurance is not named; reading it as covered is our inference from the generic definition in para 6(13).
  - Para 101Y: feedback is sought "within a period of 30 days from the sale". The call-back or survey is run by a team "not associated with sale". The listed methods are examples ("may include"), so no single method is mandated.
  - Para 101Z: a full refund once mis-selling is established.
- RBI DG Shirish Chandra Murmu, keynote at MFIN, 13 Nov 2026 (published by BIS 19 Nov). "Pseudo consent is a mere compliance formality, devoid of any meaningful impact." Also: "An unsolicited product, forcefully bundled." https://bis.org/speeches/20261119-customer-centre-building-responsible-resilient-and-sustainable-microfinance-sector
- DG Swaminathan J at MFIN, 14 Nov 2025: "Incentives should reward… good conduct, not just volumes." https://www.bis.org/review/r251201x.pdf
- RBI Microfinance Master Direction 2022 (updated 17 Jul 2025). https://www.rbi.org.in/scripts/BS_ViewMasDirections.aspx?id=12256
  - 5.1: repayments capped at 50% of household income.
  - 6A.2: the KFS must be "explained to the borrower".
  - 6A.6: no fee outside the KFS without consent.
  - 7.2.1: staff compensation must reflect conduct.
- MFIN–NCAER press release, 2 Apr 2026. 84.4% hold credit-linked insurance; about 46% have low or no formal education, highest in Bihar and UP. https://mfinindia.org/assets/upload_image/news/pdf/Press%20Release%20-%20MFIN%20releases%20NCAER%20study.pdf
- CRIF MicroLend, Jun-25 data (pp.15–16): PAR 31–180 is 33.4% for borrowers with 5+ lenders and 4.9% for those with ≤2. The 4+ segment had shrunk to 4.4% of the portfolio by Jun-26. https://www.crifscore.com/media/7364/microlend-quarterly-report-august-2026.pdf
- Bihar Act 11 of 2026:
  - s.5(5)(d): no borrower "compelled to… sign documents" other than in Hindi or the local language.
  - A disclosure statement is due 72 hours before disbursal.
  - s.2(3): its coercion and protection rules apply to RBI-regulated lenders too.
  - s.3(b): "agent" includes "automated recovery systems".
- Karnataka Act 15 of 2025: s.8 defines coercion; s.13 sets up to 10 years and ₹5 lakh.
- Precedent: Fusion Finance's welcome-call bot (12+ languages, after disbursal) asks whether a commission was demanded and escalates. Source is a vendor case study: https://decentro.tech/blog/fusion-finance-case-study/
- Counterpoint: in MFIN's own survey, 97.9% report good staff behaviour.

## Post-loan helpline (researched 30 Nov 2026)

- RBI Ombudsman Annual Report 2024-25: https://rbi.org.in/Scripts/PublicationsView.aspx?id=23441
  - 13,34,244 complaints.
  - Loans are 68.65% of complaints against NBFCs (App. 1.6).
  - Only 10.04% are rural (para 1.8).
  - 33.01% of non-maintainable closures were "first resort": she had not complained to the lender first (para 1.18).
- NCAER–MFIN 2026, Table 4.8 (PDF p.92): 62.8% of Bihar borrowers are not aware of the grievance process (59.6% aware overall). Claims: 17 of 10,342 borrowers reported receiving one (§5.2).
- MFIN helpline, FY25 ("Micro Matters: Macro View", Nov 2025): https://www.fidcindia.org.in/wp-content/uploads/2025/11/Micro-Matters-_-Macro-View-_br_India-Microfinance-Review-FY-24-25.pdf
  - 2.84 lakh calls handled by 8 executives.
  - 12 languages, none Bhojpuri or Maithili.
  - UP 23% and Bihar 19% of calls.
  - 15% of complaints took more than 30 days.
  - The page number differs between research passes (pp.93–94 vs 105–106); check before citing.
- IRDAI Annual Report 2024-25, Table I.11: group death claims settled for 99.68% of lives. So the gap is filing claims, not paying them.
- RBI NBFC RBC Directions 2025 (Id=12942):
  - Para 89: a mechanism to identify borrowers "facing repayment related difficulties".
  - Para 91: no recovery calls before 9am or after 6pm.
  - Para 92: a dedicated recovery-grievance mechanism.
  - Paras 95–97: agent authorisation and disclosure to her.
- NBFC Internal Ombudsman Directions, 14 Jan 2026: a 30-day final decision. https://rbi.org.in/Scripts/BS_ViewMasDirections.aspx?id=13274
- RB-IOS 2026: she must complain to the lender first, "with proof". She can go to the Ombudsman after 30 days. Read from the FAQ only: https://rbi.org.in/Scripts/FAQDisplay.aspx?Id=153
- RBI FREE-AI report, 13 Aug 2025: https://www.rbi.org.in/scripts/PublicationReportDetails.aspx?ID=1306
  - §4.4.54: disclose AI, offer a human on request, call from 1600/1601-series numbers.
  - Rec 16: human oversight for medium- and high-risk tasks.
- Lender-side voice AI already runs at scale, mostly for collections. Mahindra Finance with Sarvam: over 1 crore calls (company-reported). https://www.sarvam.ai/stories/mahindra-finance-voice-agents
- RBI caution on impersonation and OTP fraud, 29 Aug 2024: https://www.rbi.org.in/Scripts/BS_PressReleaseDisplay.aspx?prid=58595

## Speaker integrity and officer fraud (researched 30 Nov 2026, standard search, not primary-checked)

- RBI KYC Master Direction amendment, 10 May 2021: V-CIP recordings carry live GPS and a date-time stamp, and the official matches the customer's face to the Aadhaar or PAN photo. https://rbi.org.in/scripts/FS_Notification.aspx?Id=11783
- Aadhaar face authentication: a record 19.36 crore transactions in July 2025 (news, citing UIDAI). https://www.freepressjournal.in/business/aadhaar-face-authentication-at-record-high-1936-crore-transactions-in-july-usage-triples-in-a-year. A face-authentication SDK for partner banks was launched in Sep 2026. https://newsonair.gov.in/uidai-launches-new-software-to-simplify-aadhaar-authentication/
- DPDP Rules notified 13/14 Nov 2025, on a notice-and-consent model. Most obligations start about 18 months later. https://static.pib.gov.in/WriteReadData/specificdocs/documents/2025/nov/doc20251117695301.pdf
- Insider loan fraud, all at banks or co-operatives, none at an MFI:
  - Ghost borrowers in UP. https://www.loansjagat.com/news/loan-fraud-hits-12-districts-bank-managers-and-agents-under-rbi-radar
  - SBI Navi Mumbai: 51 fake loans, Feb 2026. https://www.freepressjournal.in/mumbai/navi-mumbai-bank-scam-sbis-cbd-belapur-branch-duped-of-690-crore-through-51-fake-personal-loans-using-forged-psu-documents
  - A Pune co-operative society. https://www.freepressjournal.in/amp/pune/fake-loans-no-emis-credit-co-operative-society-manager-booked-for-1-crore-scam-in-pune
  - We found no 2025–26 case of an MFI officer charged with fake loans. Present it as a risk we close, not a proven pattern.

## Identity check: stack and cost (researched 30 Nov 2026, planned, not built)

Prices are list prices at ₹88 = $1, US East. We could not read a Mumbai price, and face data for Indian borrowers should stay in the Mumbai region.

- **Face match to the KYC photo, and to the enrolled officer (P-ID-2, P-ID-5).** AWS Rekognition `CompareFaces`, a Group 1 image API at $0.0010 per image for the first 1M a month, falling to $0.0004 at volume. These rates come from the worked examples on https://aws.amazon.com/rekognition/pricing/ because the table did not render. Each call counts as one image.
  - Per check (derived): 3 server-picked frames × 2 comparisons (her KYC photo and the officer) = 6 images = $0.006, about ₹0.53.
- **Optional liveness on top of the random phrase (P-ID-4).** Rekognition Face Liveness costs $0.015 per check for the first 500K a month and $0.010 at volume, from the same page's examples. That is about ₹1.32 per check. The random phrase already blocks replays, so this is an upgrade, not the base.
- **Lip sync (P-ID-3).** No hosted API was found. It would be self-hosted on an open-source audio-visual sync model, such as SyncNet. Compute cost is not measured.
- **Voice match against the enrolled officer (P-ID-5).** The cloud options are gone. Azure AI Speaker Recognition was retired on 30 Sep 2025, and Microsoft named no replacement (https://mc.merill.net/message/AZ-azure-ai-speaker-recognition-retirement). Picovoice, a vendor with an interest, reports that Amazon Connect Voice ID exited in May 2026 (https://picovoice.ai/blog/microsoft-azure-ai-speaker-recognition-alternatives/). So the plan is self-hosted open source, for example SpeechBrain ECAPA-TDNN, or Picovoice Eagle on the device. Compute cost is not measured.
- **Aadhaar face authentication as an alternative to our own face match.** UIDAI's 2019 pricing regulations set ₹20 per e-KYC and ₹0.50 per Yes/No authentication, including taxes (https://www.thc.nic.in/Central%20Governmental%20Regulations/Aadhaar%20(Pricing%20of%20Aadhaar%20Authentication%20Services)%20Regulations,%202019.pdf). Circular 15 of 2025 revised these from Nov 2025 (https://uidai.gov.in/images/Circular_15_of_2025_08122025revised_Pricing_wef_Nov_2025.pdf), but we could not read its table. Separately, an AUA licence costs ₹20 lakh for two years. The lender already holds the KYC photo, so matching against it avoids both costs.
- **Total identity add-on per check:** about ₹0.53 hosted, or about ₹1.85 with Face Liveness, plus unmeasured self-hosted compute for lip sync and voice. On the slide, say "about ₹2 per check", and say the compute is not measured yet.

### Finale stand-ins (searched 7 Dec 2026, search summaries only, not read on the vendor's page)

Each is to be confirmed on the vendor's own page, and by the trial in ADR 0010, before it is quoted.

- **Face Liveness in Mumbai.** AWS's product page lists five regions for Face Liveness, Asia Pacific (Mumbai) among them, and the endpoint list shows a streaming endpoint for `ap-south-1` (https://aws.amazon.com/rekognition/face-liveness, https://docs.aws.amazon.com/general/latest/gr/rekognition.html).
- **Known speakers in OpenAI's diarising recogniser.** `gpt-4o-transcribe-diarize` is said to accept up to four known speakers, each a short reference clip. One source gives 2 to 10 seconds for the clip and a forum post quotes 1.2 to 10 seconds from an API error (https://developers.openai.com/api/docs/models/gpt-4o-transcribe-diarize.md, https://community.openai.com/t/gpt-4o-transcribe-diarize-returns-chunking-strategy-is-required-any-working-example-or-schema/1364231). Its accuracy on Hindi, Bhojpuri or Maithili is not stated anywhere we found.
- **Twilio calls to India.** Twilio's India guidelines say calls to India can be placed only from numbers outside India (https://www.twilio.com/en-us/guidelines/in/voice). What a trial account may call was not read.
- **Mouth check cost (derived, not measured).** We assume `DetectFaces` costs the same first-tier $0.0010 an image as `CompareFaces`; its own rate was not read. Three frames on each of about nine answers is 27 images, about ₹2.40 a check, on top of the figures above.

## Other lending settings and the finale (researched 6 Dec 2026, standard search, not primary-checked)

- Self-help groups. Bank loans outstanding to SHGs were about ₹3.33 lakh crore on 31 Mar 2026 (Policy Circle, citing Sa-Dhan; secondary). https://www.policycircle.org/opinion/microfinance-sector-reforms/. The last official figure we hold is ₹3.04 lakh crore to 84.94 lakh SHGs on 31 Mar 2025.
- Chit funds. About 50,000 registered chits worth about ₹75,000 crore, an industry-association estimate from 2022. They are regulated by states under the Chit Funds Act 1982, not by RBI. https://www.business-standard.com/article/specials/chit-funds-move-up-the-value-chain-face-testing-times-like-never-before-122120900780_1.html
- Informal credit. Households with a loan from an informal source fell from 25% to 19% between 2003 and 2019 (CEDA Ashoka on AIDIS). https://ceda.ashoka.edu.in/?p=10760
- Gold loans. RBI (Lending Against Gold and Silver Collateral) Directions, 2025. The witness clause is now read in the RBI text; see "Rules by lending setting" below. https://www.rbi.org.in/Scripts/NotificationUser.aspx?Id=12859
- Loan apps. RBI (Digital Lending) Directions, 2025: a cooling-off period of at least one day, and offers from several lenders shown so that she can compare them. https://www.rbi.org.in/scripts/BS_ViewMasDirections.aspx?id=12848
- Crop loans. RBI issued final Kisan Credit Card directions on 19 Jun 2026; the regional rural bank version applies from 1 Jan 2027. https://www.rbi.org.in/scripts/FS_PressRelease.aspx?prid=62981
- Identity for a new customer. RBI's KYC directions for regional rural banks allow Aadhaar fingerprint e-KYC face to face, and treat video KYC as face to face. https://rbi.org.in/scripts/BS_ViewMasDirections.aspx?id=13040
- Teach-back for loans. We found no trial of teach-back or of the Key Facts Statement for loan consent in India. The claim that teach-back is the strongest check rests on medical consent research.
- What good teach-back asks. AHRQ's health literacy toolkit (https://www.ahrq.gov/health-literacy/improve/precautions/tool5.html) says not to ask yes-or-no questions, and to treat the check as a test of the explanation and not of the person. AAFP's summary (https://www.aafp.org/fpm/2018/0700/p20.html) says to ask for her own words and not a repeat. Read on 13 December 2026 through a search summary, not in full. Neither source prescribes "why" or "why not" questions: those are our own extension.
- Finale. The hackathon page says finalists "build and demo in person" on 13 Dec before Wispr leadership, AI founders and investors, and that each round's criteria are shared in that round's details. The Round 3 criteria were not on the public page on 6 Dec. https://hackos.scaler.com/wispr/

## Privacy and calling rules (researched 7 Dec 2026, standard search, summaries only)

None of this is a legal reading. The primary texts still need to be read.

- Biometric data and data location. First found in summaries of RBI's Digital Lending Directions 2025 (IIBF brochure; Kochhar & Co. via Mondaq, https://www.mondaq.com/india/fin-tech/1636908/digital-lending-directions-2025). Both clauses are now read in the RBI text; the wording is under "Rules by lending setting" below. Whether they apply to Samjha is still not a legal reading.
- WhatsApp calls. Meta's documentation says calls a business starts are available wherever Cloud API is, except the US and Canada, and only after the user grants call permission, which she can revoke. Sources differ on daily limits and on how many unanswered calls revoke the permission. We found nothing on whether these calls are end-to-end encrypted. https://developers.facebook.com/documentation/business-messaging/whatsapp/calling/business-initiated-calls
- 1600-series numbers. TRAI's November 2025 direction moved banks and NBFCs to 1600-series numbers for service and transactional calls, with deadlines from 1 Jan to 1 Mar 2026. https://www.business-standard.com/industry/news/trai-sets-deadlines-bfsi-adopt-1600-series-official-calls-125111900858_1.html
- Automated calls. 2026 amendments to the anti-spam rules require automated and artificial-voice calls to be declared to the telecom operator. We could not confirm their effective date. Whether the rules reach WhatsApp calls is contested (IAMAI). https://www.deccanchronicle.com/amp/business/trai-tightens-anti-spam-rules-brings-ai-based-detection-automated-calls-under-framework-1988473
- Data protection rules. Notified 13 or 14 Nov 2025. The core duties on notice, consent and safeguards are reported to start 18 months later, about 13 May 2027. Check the date against the Gazette. https://www.taxmann.com/post/blog/analysis-indias-dpdp-act-and-rules/

## Rules by lending setting (researched 7 Dec 2026)

"Read" means the clause was read in the primary text on that date. "Summary" means a search summary only; read the primary text before citing it. None of this is a legal reading.

### Microfinance group

- RBI Microfinance Master Direction 2022, updated 17 Jul 2025. Read. https://www.rbi.org.in/Scripts/BS_ViewMasDirections.aspx?id=12256
  - 6A.2: "Contents of KFS shall be explained to the borrower and an acknowledgement shall be obtained that he/she has understood the same."
  - 6A.3: the KFS has "a validity period of at least three working days" for loans of seven days or more. The KFS circular (para 5) explains this as the time she has to agree, during which the lender is bound by the terms.
  - 6.6: "There shall be no pre-payment penalty on microfinance loans." A late penalty applies "on the overdue amount and not on the entire loan amount".
  - 7.1.2 to 7.1.4: a standard loan agreement and a loan card in a language she understands. The card carries the pricing factsheet, every repayment acknowledged, and the grievance nodal officer's name and number.
  - 7.1.5: "Issuance of non-credit products shall be with full consent of the borrowers", with the fee stated on the loan card. This has applied since 2022, before the 2027 mis-selling rule.
  - 7.2.2 and 7.2.3: field staff are trained to ask about household income and debt. "Training, if any, offered to the borrowers shall be free of cost." RBI does not require group training or a recognition test.
  - 7.4.2: recovery at a designated central place. 7.4.3: no calls before 9 a.m. or after 6 p.m.
- Group training and the recognition test (CGT and GRT). Summary, from old or secondary sources. They are industry practice.
  - Smart Campaign toolkit for Indian lenders, 2011: the recognition test covers the group's understanding of its responsibilities, discipline, products and services. https://findevgateway.org/sites/default/files/publications/files/mfg-en-toolkit-smart-lending-client-protection-in-the-grameen-style-group-lending-process-india-2011.pdf
  - MicroSave on Spandana, 2008: the loan is granted once the group clears the test in front of the branch manager. https://www.microsave.net/2008/12/22/jlg-loan-origination-process-and-group-recognition-test-process-spandana-india/
  - A NABARD-commissioned study of four lenders: one day of training by the loan officer and a recap in the next one or two days. https://www.nabard.org/auth/writereaddata/tender/pub_080923102436765.pdf
  - Our inference: the test is of the group, on the product in general, before her final terms exist. We found no source saying it is recorded, and no current source on how lenders run it in 2026.
- Sa-Dhan impact study with Grant Thornton Bharat, 2026: about 21% of borrowers struggle to understand the loan document, and about 90% of households are within the three-lender cap. Summary. https://www.sa-dhan.net/wp-content/uploads/2026/05/Impact-study-Report_Final.pdf

### The 2027 mis-selling rule, clauses we had not cited

RBI/2026-27/123, NBFC text. Read. https://www.rbi.org.in/Scripts/NotificationUser.aspx?Id=13493&Mode=0

- Para 6(9A)(i): mis-selling includes the sale of a product "which is neither suitable nor appropriate in view of the customer's profile evaluated at the time of sale, notwithstanding her / his explicit consent". Recorded consent alone does not answer this limb.
- Para 101V: where the lender's own product depends on a third-party product "as a risk mitigant, the customer shall be provided the option to purchase the same from any TPPS Provider". A package taken by voluntary consent is not compulsory bundling.
- Para 101W: an NBFC shall not fund a product "out of any loan facility sanctioned to the customer without her / his explicit consent". Reading this as covering an insurance premium deducted from the loan is our inference.
- Para 101X: user interfaces must not use dark patterns, and are "subject to user testing and periodic internal audit".
- The parallel text for commercial banks (Id=13485, paras 85U to 85Z) is read. Its opening refers to commercial banks other than small finance banks, regional rural banks and local area banks; whether those have their own parallel text is not confirmed.

### Bank or rural bank branch

- KFS circular RBI/2024-25/18. Read. https://rbi.org.in/Scripts/NotificationUser.aspx?Id=12663&Mode=0
  - Para 7: charges recovered for third parties, "such as insurance charges", are part of the APR and disclosed separately, with a receipt for each payment.
  - Para 8: a charge not in the KFS cannot be levied "without explicit consent of the borrower".
  - Para 10: credit card receivables are exempt.
- Floating rates, circular of 18 Aug 2023 (RBI/2023-24/55), for EMI-based personal loans: at sanction she is told the possible effect of a rate change on the instalment or tenor, and she gets a statement each quarter. A 2025 amendment made the switch to a fixed rate the lender's option. Summary, from RBI's FAQ. https://www.rbi.org.in/scripts/NotificationUser.aspx?Id=12529
- Guarantors. We found no RBI rule requiring the lender to explain the liability to a guarantor or to test that it was understood. Not found is not the same as absent.

### Gold loan counter

RBI (Lending Against Gold and Silver Collateral) Directions, 2025, updated 29 Sep 2025. Read. https://www.rbi.org.in/Scripts/NotificationUser.aspx?Id=12859&Mode=0

- Communication "shall be in the language of the region or in a language as chosen by the borrower. For an illiterate borrower, important terms and conditions shall be explained in the presence of a witness, who shall not be an employee of the lender."
- Para 23: she must be present at assaying, and deductions are explained to her. Para 27: an assay certificate in duplicate.
- Assaying and auction charges go in the loan agreement and the KFS.
- Para 11: a bullet loan is renewed only after accrued interest is paid. For a bullet loan the loan-to-value ratio counts the total due at maturity.
- Auction: the lender's policy sets the trigger and the notice period. Para 40: the reserve price is at least 90% of current value, or 85% after two failed auctions. Para 41: the first auction is held in the lending branch's district. Any surplus is refunded within seven working days.
- The gold is returned on the day of repayment, and within seven working days at most.

### Loan app

RBI (Digital Lending) Directions, 2025. Read. https://www.rbi.org.in/Scripts/BS_ViewMasDirections.aspx?id=12848

- Para 10: she may exit "by paying the principal and the proportionate APR without any penalty" in a cooling-off period the lender's board sets, "not being less than one day". This is the only cooling-off rule we found, and it covers digital loans only.
- Para 12(i): the app must not access files, contacts or call logs. "A one-time access can be taken for camera, microphone, location or any other facility necessary for the purpose of on-boarding/ KYC requirements only, with the explicit consent of the borrower."
- Para 13(iii): "no biometric data is stored/ collected by the RE and LSP, unless allowed under extant statutory guidelines".
- Para 13(iv): "all data is stored only in servers located within India". Data processed abroad "shall be deleted from servers outside India and brought back to India within 24 hours of processing".
- Para 7(ii): no automatic increase in a credit limit. Para 8: digitally signed documents go to her by email or SMS. Para 11: nodal grievance officers named in the KFS.
- Open question for a lawyer: whether Samjha is a lending service provider under these directions when the loan is signed in person at a group meeting. If it is, paras 12 and 13 apply to it directly.

### Self-help group

- RBI Master Circular on the SHG-Bank Linkage Programme, RBI/2024-25/05, 1 Apr 2024. Read; a later edition may exist. https://rbi.org.in/scripts/BS_ViewMasterCirculars.aspx?Id=12649&Mode=0
  - A group may open an account whether registered or not. Loans are sized as a multiple of the group's savings.
  - "A simple system requiring minimum procedures and documentation is a precondition".
  - It sets no disclosure or comprehension step for individual members.
- Documents: an inter-se agreement signed by all members, an application, and an agreement with the bank; identity checks cover office bearers only. Summary (NABARD formats, MicroSave FAQ).

### Chit fund

Chit Funds Act, 1982. States regulate; RBI does not. Summary; the Act itself is not read. https://financialservices.gov.in/beta/sites/default/files/2022-10/4.%20THE%20CHIT%20FUNDS%20ACT,%201982.pdf

- The chit agreement must state the maximum discount, how the discount is shared, and how the prized subscriber is picked.
- The 2019 amendment raised the foreman's maximum commission from 5% to 7% and lets the two subscribers required at a draw attend by video. Whether it has commenced is not confirmed. https://www.legitquest.com/act/chit-funds-amendment-act-2019/70EE
- The foreman may take security from a prized subscriber for her future instalments.
- The discount ceiling is not confirmed: 30% in the 1982 bill, with a later proposal of 40%.

### Moneylender

Bihar Money-Lenders Act, 1974. Summary, from Indian Kanoon; not checked for later amendments. https://future.indiankanoon.org/doc/92168487/

- s.5: registration. s.7: an account for each debtor, a yearly statement, and a signed receipt for every payment.
- s.9: a court shall not decree interest above 12% a year on a secured loan or 15% on an unsecured one.

### Not read in this round

- Insurance regulator (IRDAI) rules on group credit life: the certificate she should get, any free-look period, and who may sell.
- Crop loans and the Kisan Credit Card directions, beyond the entry above.
- The MFIN Guidance Note 2026 and the industry Code of Conduct (4th edition, Oct 2022), which are the likeliest current sources on group training and non-bundling.

## Borrower problems after signing (researched 7 Dec 2026)

Only ThePrint's report was read directly. Every other entry is a search summary; read the source before citing it. News reports are accounts by borrowers and families, and lenders or police dispute some of them.

- ThePrint ground report from Bihar, 30 Dec 2025. Read. https://theprint.in/ground-reports/bihar-women-are-trapped-in-debt-spiral-microfinance-companies-are-the-new-sahukars/2814714/
  - Borrowing to repay: a neighbour describes one couple's loans growing from about ₹40,000 to ₹3 lakh across lenders.
  - Forged identity: a 74-year-old borrower was found after her death to hold four Aadhaar cards, one giving her age as 51, because lenders do not approve loans above 60.
  - Death and insurance: a lender's employee says credit life cover is optional "but most borrowers do take it", that the insurer pays the lender, and that staff may not demand repayment while a claim is processed.
  - Recovery: families describe agents visiting late in the evening and collecting from other group members on the day of a death. Villagers say police dismiss their complaints; an activist says only one case in Siwan was ever registered.
  - Closure: a borrower who had repaid says the lender asked for her documents again before closing the loan.
  - Sa-Dhan figures quoted there, as of Oct 2025: ₹51,852 crore outstanding in Bihar across 172 lakh accounts.
- AIDWA study of women borrowers: more than 30% reported verbal abuse, and more than 50% of those with several loans. Summary. https://m.thewire.in/article/women/women-are-bearing-the-burden-of-indias-growing-debt-crisis-study
- Loans in her name, used by others. Summary.
  - Jharkhand: loans of over ₹16 lakh taken in another woman's name (Mint). https://www.magzter.com/nl/stories/newspaper/Mint-Mumbai/JHARKHAND-FLIGHT-OF-THE-DEBTRIDDEN-WOMEN
  - Bhopal: self-help group members allege loans of ₹40,000 each were sanctioned in their names and never handed over; the organisation denies it. https://www.freepressjournal.in/bhopal/self-help-group-women-allegedly-trapped-in-loan-scam
- Threats reported at a Karza Mukti meeting in Patna: agents staying outside homes until midnight, taking household goods, and threatening to block Aadhaar cards and scheme benefits. Summary, from a party publication. https://www.liberation.org.in/detail/karza-mukti-mahila-sammelan-bihar-women-raise-voices-against-microfinance-exploitation
- Collections taken by staff. Summary.
  - Madhya Pradesh, 2025: an officer allegedly took about ₹5.74 lakh from 20 clients and deleted loan cards. https://www.thehitavada.com/Encyc/2025/5/24/Two-former-MML-Relationship-Officers-booked-in-financial-fraud-cases.html
  - Punjab: a collection officer arrested over ₹2.78 lakh. https://www.tribuneindia.com/news/punjab/field-officer-arrested-for-embezzling-rs-2-78-lakh
  - This updates the earlier note that we found no microfinance officer case: these are thefts of repayments, not fake loans.
- Fake lenders. Summary.
  - Darbhanga, 2026: more than 500 women reportedly lost about ₹2 crore in eight days to a firm calling itself Asmita Micro Finance. https://patnapress.com/darbhanga-microfinance-scam-women-duped-asmita-2026/
  - Government fact-checkers flagged fake Mudra loan letters asking for a ₹350 processing fee. https://newsonair.gov.in/govt-debunks-fake-approval-letter-claiming-to-grant-loan-under-pmmy-on-payment-of-rs-350-as-processing-fee/
- Lender caps. Summary.
  - MFIN's guardrails cap a borrower at three microfinance lenders and ₹2 lakh of total debt, in force from 1 Apr 2025. https://www.business-standard.com/finance/news/after-rbi-strictures-mfis-tighten-norms-to-make-lending-more-responsible-124112500895_1.html
  - 88.7% of borrowers had two or fewer lenders in Oct 2025. https://www.business-standard.com/amp/finance/news/nbfc-fintech-microloans-mfin-regulatory-watch-borrower-cap-125102301170_1.html
  - Bihar's 2026 Act is reported to cap lenders per borrower at two. Not checked in the Act. https://www.businessworld.in/article/in-ra-warns-bihar-s-microfinance-bill-could-delay-sector-recovery-596682
- Credit bureau complaints: 4,585 to the RBI Ombudsman in FY25, over 84% about loans. Summary. https://knnindia.co.in/news/newsdetails/sectors/financefintech/rbi-ombudsman-complaints-jump-1355-in-fy25-cic-grievances-hit-3-year-high-rbi-report
- Recovery rules. Summary; we found a February 2026 draft and a revised draft, not the final text.
  - Reported to start 1 Jul 2026: contact only between 8 a.m. and 7 p.m., calls recorded, and no hand-over to a recovery agent while a complaint is open. https://the420.in/rbi-recovery-agents-curbs-no-abuse-fixed-hours-july/
  - These hours differ from the microfinance direction's 9 a.m. to 6 p.m. (7.4.3). Which applies to a microfinance loan is not confirmed.
- Penal charges, RBI/2023-24/53 of 18 Aug 2023: a late penalty is a charge, not added interest, and no interest is computed on it. Summary, from a bank's page. https://www.icicibank.com/personal-banking/loans/home-loan/penal-charges
- Crisis line. Tele MANAS, the health ministry's free mental health line on 14416, open all hours since 10 Oct 2022. Summary; sources differ on how many languages it covers, and Bhojpuri and Maithili are not confirmed. https://pib.gov.in/PressReleasePage.aspx?PRID=2022057
- Not found: how a group credit life claim is split between lender and nominee under the insurance regulator's rules; any source on agents taking a cut at cash withdrawal.

## Competition, market in rupees and platform (researched 7 Dec 2026)

- Voice AI already sold to Indian lenders. Summary, from the vendors' own marketing pages; none was checked with a lender.
  - Gnani describes automated welcome calls for approved loans, in the customer's language. https://www.gnani.ai/resources/blogs/why-nbfcs-are-betting-big-on-vernacular-voice-ai
  - SquadStack describes calls after disbursal to set up the repayment mandate and activate insurance. https://www.squadstack.ai/blog/post-loan-disbursement-onboarding-calls-ai-voice-for-banks
  - Others found selling reminders and collection calls to lenders: Skit, Awaaz, Bolcho, Vistara, Bonvoice. https://www.awaaz.ai/blog/top-ai-voice-agents-for-nbfcs-india
  - Our inference: every product found works after the loan is paid out. We found none that tests her understanding before she signs. One search does not show that none exists.
- Market in rupees. Derived.
  - Starting market: about 1.16 crore loans a year in Bihar and UP × ₹100 = about ₹116 crore a year.
  - All microfinance: about 4.14 crore loans disbursed in FY26 × ₹100 = about ₹414 crore a year.
  - Both rest on the ₹100 price, which is untested, and on the share-to-count assumption above.
- Margin per check. Derived: ₹100 less about ₹14 on the mini model and about ₹2 for the identity check leaves about ₹84. Hosting in India, support and the staff for the private check are not costed.
- Aadhaar face authentication runs as UIDAI's own Android app (Aadhaar FaceRD), started by a call from the lender's app. Stated from general knowledge of the product; not checked against UIDAI's documents in this round. It is one reason `docs/adr/0008-web-app-now-android-module-for-a-pilot.md` plans an Android module.
- The finale. The hackathon page still said on 7 Dec that each round's criteria are shared in that round's details, and showed none for Round 3. It lists ₹30 lakh in prizes across 15 teams. Read. https://hackos.scaler.com/wispr/

## 13 December architecture and judging update

[Voice research](voice-research-2026.md) is the current source review for Plivo India pricing and transport, Vercel limits, speech models, processing in India, MediaPipe, and carrier/lender constraints. It distinguishes public list prices and written rules from tests run on this account. It supersedes the older architecture/cost comparisons above where they assume Twilio, cloud identity, or conversational speech on the signing path. The team supplied the mentor and jury scoring weights; those are transcribed in the [validation matrix](finale-validation.md), not measured project results. No validated per-check cost, TAM in rupees, willingness to pay, field error rate or stage completion time is claimed for the new architecture.

## Unverified from this round

- Group training and a recognition test before disbursal are confirmed as industry practice, from old and secondary sources (see "Microfinance group" above). How lenders run them in 2026, and whether any are recorded, is not confirmed.
- No cooling-off period was found for loans that are not digital. The three-day free exit in `docs/product.md` is a condition Samjha sets. The nearest rules are the KFS's three-working-day validity before signing, the one-day cooling-off for digital loans, and Bihar's 72-hour disclosure before disbursal.

- IRDAI Sep 2026 consultation on banning loan-insurance bundling (news only).
- SFB insurance-bundling probe, 2024 (news).
- Karnataka suicide counts (news).
- How the MFIN helpline complaint categories split (read off a chart).
- Whether the Bihar Act has commenced.
- No quantitative source found for borrowers signing blank or unread forms.
