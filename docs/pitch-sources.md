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

## Unverified from this round

- IRDAI Sep 2026 consultation on banning loan-insurance bundling (news only).
- SFB insurance-bundling probe, 2024 (news).
- Karnataka suicide counts (news).
- How the MFIN helpline complaint categories split (read off a chart).
- Whether the Bihar Act has commenced.
- No quantitative source found for borrowers signing blank or unread forms.
