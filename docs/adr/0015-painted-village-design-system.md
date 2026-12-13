# 0015. Painted scenes and paper panels replace the NeoPOP look

Date: 13 December 2026. Status: accepted.

## Context

The app used NeoPOP, a published design language that belongs to another Indian fintech brand: black ground, flat neon panels, hard offset shadows. The landing page used a third look of its own. Neither said anything about the borrower, and the two did not match.

## Decision

One system for every screen, described in `docs/design/system.md`. Its structure was studied from cofounder.co: a painted hero, frosted panels over paintings, two-tone headlines, restrained graphite buttons. Nothing of that site is copied into this repository: no code, image, font, logo or text. The paintings are generated for Samjha and show a village in Bihar, the typeface is Onest, and the speech-shaped edge, marigold voice key and term paintings are our own.

## Consequences

- The app is light only.
- The borrower's screen shows a full painting per term. The three clause terms (`can_lose`, `others_owe`, `can_change`), which had no picture file, now have one.
- Pictures are heavier in pixels but not in bytes: each term is under 125 KB, about the same as before.
- Outfit and Fraunces are removed; Onest is added.

## Alternatives not chosen

- Recolouring NeoPOP: it would still read as that brand.
- The five landing mocks in `docs/design/landing/`: already rejected as generic.
