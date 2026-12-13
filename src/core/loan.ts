import type { Loan } from "./types";

// Illustrative borrower from the Round 1 brief; not a real person or loan.
export const SEED_LOAN: Loan = {
  id: "loan-sunita-001",
  borrowerName: "सुनीता देवी",
  principal: 40000,
  fee: 800,
  insurancePremium: 600,
  cashInHand: 38600,
  instalment: 870,
  instalmentDay: "tue",
  weeks: 52,
  totalRepayment: 45240,
  latePenaltyPerWeek: 50,
  coolingOffDays: 3,
};

// A second illustrative loan with different figures, weeks and day. It exists to
// show that nothing in the check is written for one loan: the lines, the
// grader, the guard and Ask Samjha all read these numbers.
export const SECOND_LOAN: Loan = {
  id: "loan-rekha-002",
  borrowerName: "रेखा कुमारी",
  principal: 25000,
  fee: 500,
  insurancePremium: 400,
  cashInHand: 24100,
  instalment: 560,
  instalmentDay: "fri",
  weeks: 50,
  totalRepayment: 28000,
  latePenaltyPerWeek: 30,
  coolingOffDays: 3,
};


// Two more illustrative loans, repaid monthly, that carry clauses beyond the
// six-fact floor. They are data only: the check runs them with the same code
// (P-FACT-1, P-FACT-2). Lines are drafts until approved (T2).
export const GOLD_LOAN: Loan = {
  id: "loan-meena-003",
  borrowerName: "मीना देवी",
  principal: 50000,
  fee: 500,
  insurancePremium: 300,
  cashInHand: 49200,
  instalment: 4600,
  instalmentDay: "mon",
  weeks: 12,
  totalRepayment: 55200,
  latePenaltyPerWeek: 100,
  coolingOffDays: 3,
  cadence: "month",
  instalmentDate: 10,
  clauses: [
    {
      factId: "can_lose",
      explain: {
        hi: "आपने जो सोने के गहने गिरवी रखे हैं, वे लोन चुकने तक कंपनी के पास रहेंगे। अगर तीन महीने तक किस्त नहीं भरी, तो वे गहने नीलाम हो सकते हैं, यानी बेच दिए जाएँगे।",
        bho: "रउआ जवन सोना के गहना गिरवी रखले बानी, ऊ लोन चुकला ले कंपनी के लगे रही। अगर तीन महीना ले किस्त ना भरनी, त ऊ गहना नीलाम हो सकेला, मतलब बेच दिहल जाई।",
        mai: "अहाँ जे सोनाक गहना गिरवी रखलहुँ, से लोन चुकबा धरि कंपनी लग रहत। जँ तीन मास धरि किस्त नहि देब, तँ ओ गहना नीलाम भऽ सकैत अछि, माने बेचि देल जायत।",
      },
      ask: {
        hi: "अपने शब्दों में बताइए, अगर किस्त नहीं भरी तो आपके गहनों का क्या होगा?",
        bho: "अपना तरह से बताईं, अगर किस्त ना भरनी त राउर गहना के का होई?",
        mai: "अहाँ अपन शब्द मे कहू, जँ किस्त नहि देब तँ अहाँक गहनाक की हएत?",
      },
      explainEn:
        "The gold jewellery you pledged stays with the company until the loan is repaid. If you miss instalments for three months, it can be auctioned, that is, sold.",
      askEn: "In your own words, what happens to your jewellery if you do not pay?",
      concepts: {
        asset: ["गहन", "सोना", "सोने", "जेवर", "gahna", "gehna", "gahne", "sona", "gold", "jewel"],
        taken: ["नीलाम", "बेच", "बिक", "जब्त", "ले ले", "ले लेग", "ले लेंग", "चले जा", "चला जा", "चल जाई", "चलि जा", "neelam", "nilam", "bech", "bik", "auction", "sold", "sell"],
      },
    },
  ],
};

export const BANK_LOAN: Loan = {
  id: "loan-kavita-004",
  borrowerName: "कविता देवी",
  principal: 100000,
  fee: 1000,
  insurancePremium: 2000,
  cashInHand: 97000,
  instalment: 9200,
  instalmentDay: "thu",
  weeks: 12,
  totalRepayment: 110400,
  latePenaltyPerWeek: 200,
  coolingOffDays: 3,
  cadence: "month",
  instalmentDate: 5,
  clauses: [
    {
      factId: "can_change",
      explain: {
        hi: "इस लोन का ब्याज आगे बदल सकता है। ब्याज बढ़ा, तो आपकी किस्त भी बढ़ सकती है।",
        bho: "एह लोन के ब्याज आगे बदल सकेला। ब्याज बढ़ी, त राउर किस्त भी बढ़ सकेला।",
        mai: "एहि लोनक ब्याज आगू बदलि सकैत अछि। ब्याज बढ़त, तँ अहाँक किस्त सेहो बढ़ि सकैत अछि।",
      },
      ask: {
        hi: "अपने शब्दों में बताइए, आगे चलकर क्या बदल सकता है?",
        bho: "अपना तरह से बताईं, आगे चल के का बदल सकेला?",
        mai: "अहाँ अपन शब्द मे कहू, आगू की बदलि सकैत अछि?",
      },
      explainEn: "The interest rate on this loan can change later. If it rises, your instalment can rise too.",
      askEn: "In your own words, what can change later?",
      concepts: {
        rate: ["ब्याज", "सूद", "रेट", "byaj", "byaaj", "sood", "rate", "interest"],
        instalment: ["किस्त", "क़िस्त", "kist", "kisht", "qist", "instalment", "installment", "emi"],
      },
    },
    {
      factId: "others_owe",
      explain: {
        hi: "इस लोन में रमेश जी आपके गारंटर हैं। अगर आप किस्त नहीं भरेंगी, तो बैंक बाकी पैसा रमेश जी से माँगेगा।",
        bho: "एह लोन में रमेश जी राउर गारंटर बानी। अगर रउआ किस्त ना भरब, त बैंक बाकी पइसा रमेश जी से माँगी।",
        mai: "एहि लोन मे रमेश जी अहाँक गारंटर छथि। जँ अहाँ किस्त नहि देब, तँ बैंक बाँकी टाका रमेश जी सँ माँगत।",
      },
      ask: {
        hi: "अपने शब्दों में बताइए, अगर आप नहीं भरेंगी तो पैसा और किसे भरना पड़ेगा?",
        bho: "अपना तरह से बताईं, अगर रउआ ना भरब त पइसा अउर केकरा भरे के पड़ी?",
        mai: "अहाँ अपन शब्द मे कहू, जँ अहाँ नहि देब तँ टाका आर ककरा देबय पड़तनि?",
      },
      explainEn: "Ramesh ji is your guarantor on this loan. If you do not pay, the bank will ask him for the rest.",
      askEn: "In your own words, if you do not pay, who else must pay?",
      concepts: {
        who: ["रमेश", "ramesh", "गारंटर", "गारंटी", "ज़मानत", "जमानत", "guarantor", "zamanat", "jamanat"],
      },
    },
  ],
};

export const LOANS: Record<string, Loan> = {
  [SEED_LOAN.id]: SEED_LOAN,
  [SECOND_LOAN.id]: SECOND_LOAN,
  [GOLD_LOAN.id]: GOLD_LOAN,
  [BANK_LOAN.id]: BANK_LOAN,
};
