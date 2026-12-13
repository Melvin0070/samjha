# Design system

The look of every screen since 13 December 2026. Why it changed: [ADR 0015](../adr/0015-painted-village-design-system.md).

**Idea.** Paintings of the place the loan is signed in, with quiet paper panels on top. Colour comes from the paintings. The interface itself is paper, graphite and one marigold.

## Where things live

| Thing | File |
|---|---|
| Tokens and every shared class | `src/app/globals.css` |
| Landing page only | `src/components/landing/landing.module.css` |
| Compliance tables and the seal check | `src/components/compliance/compliance.module.css` |
| Officer top bar and wordmark | `src/components/AppHeader.tsx` |
| One painting per loan term, 800 px | `public/art/` |
| Wide scenes | `public/scenes/` |
| The prompts that made them | `scripts/render-art.mjs` |

## Colour

| Token | Means |
|---|---|
| `--paper`, `--card`, `--well` | Page, panel, recessed or disabled |
| `--ink`, `--ink-2`, `--ink-3` | Text, secondary text, the quiet half of a headline |
| `--marigold` | The voice: what she speaks into, Samjha's turn, the current term. Also "try again". |
| `--leaf` | Passed, verified, released |
| `--brick` | Stopped, broken, voided |
| `--sky` | Her words in a transcript, and neutral notices |

Each of the last four has a `-wash` for the fill and an `-ink` for text on that fill. State is never colour alone: a tag, a tick or a sentence says it too.

## Type

Onest for Latin, Anek Devanagari for Hindi, Bhojpuri and Maithili. Both are open licence and served from the app. Weight 400 to 500; size carries hierarchy, not boldness. Sentence case everywhere. Landing headlines run in two tones, ink then `--ink-3`.

## Parts

- `.key`: graphite, the main action. One per view.
- `.key-quiet`: white, the other actions. `.key-go`: green, the demo release only. `.key-voice`: marigold, anything that opens the microphone.
- `.talk-key`: the large key on her screen. Marigold when it is her turn, green while she speaks, white while Samjha speaks or thinks.
- `.tag` with `data-tone` of `pass`, `retry`, `void` or `bad`.
- `.pop`: a paper panel. `.verdict` and `.fact`: a painting with a panel on it.
- The speech edge (`src/components/landing/wave-edge.tsx`): where a painting meets the paper, the boundary is a line of speech.

## The signing flow

One step per screen and one dark key per step. `src/components/flow/` holds the parts.

- **Steps** (`FlowSteps`): loan, her need, camera, check, release. Officer pages only; her own screen never shows it. On a phone only the current step is written out.
- **Choices**: whose loan, her language, how she does the check. The last shows only for the loan that has recordings.
- **Result**: the ending and its next action on one side, the evidence on the other. After release, the list of what comes next.
- **After the check** (`AfterNav`): Result, Ask Samjha and Report an extra charge sit side by side.
- **System status** (`SystemStatus`): one folded line. A store fault is never folded.

The landing page's feature lists are in `src/components/landing/overview.ts`. An item moves from `NEXT` to `BUILT` only when `docs/product.md` says it is built.

## Motion

Quiet, and only transform and opacity. Panels rise 12 to 14 px, a new term's painting settles in, the hero drifts slowly and the speech edge murmurs. Landing sections arrive with the scroll through `animation-timeline`, with no script. Nothing she has to do waits on an animation, and `prefers-reduced-motion` turns all of it off.

## Rules

- Her screen needs no reading. The painting says which term it is and the figure sits on a near-opaque panel.
- No `backdrop-filter` on her screen below 900 px: the phone may be a low-end Android.
- Paintings never show a clear face, text or numbers, and no one in them is a real borrower.
- Targets are at least 44 px. 
- Every figure on the landing page comes from `src/core/loan.ts`.
