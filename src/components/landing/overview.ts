/** Copy for the product overview. An item under BUILT must be "Built" in docs/product.md; the rest belongs in NEXT. */

export const ENDINGS = [
  { when: "She says every term back", then: "The loan can be released.", state: "Release opens", tone: "pass" },
  { when: "She wants less money", then: "The check stops. The branch issues new terms.", state: "New terms", tone: "retry" },
  { when: "She refuses the insurance", then: "The branch removes it. She confirms only the new cash in hand.", state: "One recheck", tone: "retry" },
  { when: "She does not want the loan", then: "The check closes. No release.", state: "Closed", tone: undefined },
  { when: "A term is still unclear", then: "A branch person takes over.", state: "Branch review", tone: "bad" },
] as const;

export const BUILT = [
  {
    title: "Before she signs",
    items: [
      "Her need, in her own words",
      "A choice when the loan is larger than she asked for",
      "The camera announced first, with the right to refuse. No picture leaves the phone",
      "The loan’s arithmetic checked before the first question",
    ],
    href: "/demo",
    link: "Start a check",
  },
  {
    title: "During the check",
    items: [
      "Six terms in Hindi, Bhojpuri and Maithili",
      "The cost of the loan in rupees, and what happens if she misses a week",
      "Her own questions answered midway",
      "Prompting by someone else voids the answer",
      "Group, gold and bank loans through one check",
    ],
    href: "/demo",
    link: "Play a recorded check",
  },
  {
    title: "After the release",
    items: [
      "Ask Samjha, answered from her record",
      "An extra charge reported, read back and filed",
      "A complaint number and a date 30 days out",
      "A named person decides the case",
    ],
    href: "/demo",
    link: "Finish a check to try these",
  },
  {
    title: "For compliance",
    items: [
      "Every check by branch and product, with its outcome and time",
      "Flags for coaching, a refused camera and answers held offline",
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
