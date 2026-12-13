/** Copy for the product overview. An item under BUILT must be "Built" in docs/product.md; the rest belongs in NEXT. */

export const ENDINGS = [
  { when: "She says every term back", then: "The loan can be released.", state: "Release opens", tone: "pass" },
  { when: "She wants less money", then: "The check stops. The branch issues new terms.", state: "New terms", tone: "retry" },
  { when: "She refuses the insurance", then: "The branch removes it. She confirms only the new cash in hand.", state: "One recheck", tone: "retry" },
  { when: "She does not want the loan", then: "The check closes. No release.", state: "Closed", tone: undefined },
  { when: "A term is still unclear", then: "A branch person takes over.", state: "Branch review", tone: "bad" },
] as const;

/** The first-round questions of `src/core/understanding.ts`, on the seed loan (R-FACT-8). */
export const UNDERSTANDING = [
  { sort: "What if", ask: "You miss two weeks of instalments. How much penalty in all?", shows: "She works out a case, so repeating a figure is not enough." },
  { sort: "Why", ask: "The loan is ₹40,000. Why will less come to your hand?", shows: "She gives the reason behind the number." },
  { sort: "Why not", ask: "Someone says one week was missed, pay ₹200. Will you pay?", shows: "She turns down a demand that is not in her loan, and says why." },
] as const;

export const BUILT = [
  {
    title: "Before she signs",
    items: [
      "Her need, in her own words",
      "A choice when the loan is larger than she asked for",
      "A live-person check by camera, announced first and free to refuse",
      "The loan’s arithmetic checked before the first question",
    ],
    href: "/demo",
    link: "Start a check",
  },
  {
    title: "During the check",
    items: [
      "Six terms in Hindi, Bhojpuri and Maithili",
      "The cost of the loan in rupees",
      "What-if and why questions, not only figures",
      "Her own questions answered midway",
      "Prompting by someone else voids the answer",
      "Group, gold and bank loans through one check",
    ],
    href: "/demo",
    link: "Play a recorded check",
  },
  {
    title: "On a phone call",
    items: [
      "All six terms by voice alone, in the same three languages",
      "Refusing the insurance, then a call back with the new amount",
      "Ring in to hear the sample loan, or press zero for a person",
      "A simulated call to play here. Real calls need our test line",
    ],
    href: "/demo",
    link: "Listen to the simulated call",
  },
  {
    title: "When something goes wrong",
    items: [
      "No signal: the recorded check carries on and is graded later",
      "No microphone: the officer types her answers",
      "Still unclear after retries: a branch person takes over",
      "Someone else will repay: she is told that she is the one who owes",
    ],
    href: "/break",
    link: "Try to break the judge",
  },
  {
    title: "After the release",
    items: [
      "Ask Samjha, answered from her record",
      "An extra charge reported, read back and filed",
      "A complaint number and a date 30 days out",
      "A reviewer decides the case from approved outcomes",
      "A check-back asks if she took the loan and chose the add-on",
    ],
    href: "/demo",
    link: "Finish a check to try these",
  },
  {
    title: "For compliance",
    items: [
      "Every check by branch and product, with its outcome and time",
      "Flags for coaching, a refused camera and answers held offline",
      "Calls and app checks in one sealed record",
      "Seals anyone can test by changing one word",
      "Sanction letter figures reviewed beside the letter",
    ],
    href: "/compliance",
    link: "Open the compliance view",
  },
] as const;

export const NEXT = [
  "Matching her face to the lender’s photo",
  "Terms pulled from the lender’s own system",
  "A private call back inside the free-exit days",
  "Helpline by phone and WhatsApp",
  "Real payouts. The demo moves no money",
] as const;
