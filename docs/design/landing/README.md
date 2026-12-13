# Landing page design notes

History. The landing page at `/` now follows [the design system](../system.md). None of the mocks below was chosen. They are kept so the next designer can start from what was tried and why it was not enough.

## What was looked at

- An X post of 20 SaaS landing pages (Saboor, 24 Nov 2026). Shared pattern: a large light serif headline with a muted or italic second line, a small pill label above it, one dark rounded primary button, the product screen floating over a full-width scene, rounded cards, and one accent colour.
- Mobbin website sections: Origin (two-line serif headline, question then answer), Function (italic accent word, "STEP 01" labels, cream and rust), PlayAI (one big voice element as the hero), Wise (a real market scene).

## Audit against the Checklist Design landing page checklist

Source: https://www.checklist.design/website/landing-page

| Item | State on the first mocks | What the second round changed |
|---|---|---|
| Headline | Clear in most; "Understood, not just signed." did not say what the product does | Kept |
| Subheadline | A three-sentence problem story, not one line about the product | One line: what Samjha does at signing |
| Hero visual | The sample exchange card works as a product screenshot | Kept |
| Primary CTA | "Source on GitHub" was a second equal button | GitHub became a text link; "Try the demo" is the only button |
| Social proof | None, and none may be invented (gate G10) | Not added; product facts carry trust instead |
| Key benefits | Only mechanism, no outcomes | Three outcomes: she knows what she owes, no reading needed, the lender gets a record |
| Objection handling | No FAQ | Four questions, each answered from a requirement (R-FAIL-4, R-FAIL-6, R-ASK-1) |
| Repeated CTA | None at the bottom | Closing band with "Try the demo" |
| Footer | Notice only, no links, no contrast | Contrasting footer with links, tagline and the notice |

## The five mocks (second round)

Each shows the same content in a different look. Figures match `src/core/loan.ts`.

1. [Mitti](landing-mock-1-mitti.png): cream, Fraunces serif with a rust italic line, rust gradient stage.
2. [Raat](landing-mock-2-raat.png): night, Instrument Serif, dusk gradient stage, amber accent.
3. [Neel](landing-mock-3-neel.png): light grey, Space Grotesk, blue accent, monospace labels.
4. [Haldi](landing-mock-4-haldi.png): deep green poster, Outfit Black capitals, turmeric yellow.
5. [Kagaz](landing-mock-5-kagaz.png): paper, Playfair Display, monospace statement label, hard shadows.

Verdict from Sabari: none of the five is good enough. They read as generic SaaS templates. The structure and copy above are reusable; the look was settled later, in the design system.

## Rules any design must keep

- Every figure comes from `src/core/loan.ts`; no invented metrics, logos, counts or ratings (gate G10).
- No phone number anywhere.
- Keep the demonstration notice.
- Landing styles stay in `landing.module.css`; `globals.css` is shared with `/demo`.
