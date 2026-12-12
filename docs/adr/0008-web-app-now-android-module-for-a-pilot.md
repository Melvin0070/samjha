# 0008. A web app now; an Android module inside the lender's app for a pilot

Applies to the client only. The server, the grading and the record do not change with the client.

## Context

The question comes up from every reviewer: why is Samjha a web app and not a native phone app, React Native or Flutter?

- The phone in the check is the field officer's, issued by the lender. It is not hers. In GSMA's 2025 survey 36% of Indian women own a smartphone, and about half of Bihar's women have no phone of their own (`docs/pitch-sources.md`). Stages 5 to 7 reach her by an ordinary phone call and need no app.
- The value is on the server: two recognisers, the parser, the ledger and the release (ADR 0001, 0005, 0006). The client captures the microphone, plays audio and holds one WebRTC connection. A browser does all three.
- The app must open from a link, with no install and no keys, for a judge or a lender's compliance head (ADR 0004).
- RBI's digital lending rules limit a lender's app on the borrower's own phone to one-time camera and microphone access for onboarding and identity checks. An app on her phone that listens for a whole check sits badly with that. A check on the lender's device does not raise it.

A browser falls short in five places that the planned work needs:

| Need | Planned in | What a browser cannot do well |
|---|---|---|
| Checks with no signal | P-OFF-* | Storage can be evicted, and upload in the background is unreliable. |
| Refuse to run on the loudspeaker | P-PRIV-1 | It cannot reliably tell a wired headset from the speaker. |
| A client that has not been tampered with | R-GUARD-8, ADR 0006 | It cannot attest the device or the app. |
| Aadhaar face authentication under the lender's licence | P-ID-* | UIDAI's face check runs as a separate Android app, started by an app-to-app call. |
| A locked-down field phone | P-PRIV-*, P-OFF-4 | The lender's device management governs installed apps, not a browser tab. |

## Decision

1. Through the finale on 13 December 2026, Samjha stays one Next.js web app.
2. For a pilot with real borrowers, the client becomes a thin Android module, written in Kotlin, that sits inside the lender's existing field app. It holds the five things in the table and nothing else. The server routes, the token and the grading stay as they are.
3. No iOS client, and no React Native or Flutter rewrite. Field officers carry Android phones. A cross-platform runtime would mainly buy iOS, and it is heavier to embed in another company's app than a Kotlin module.

Point 2 is a plan, not a commitment. It is confirmed or changed with the first lender, whose field app decides how the module is embedded.

## Consequences

- The planned items in the table are not built for the browser first and ported later. Offline checks may be prototyped on the keyless recorded path, which already plays lines with no model.
- A lender whose field app is itself a web view can still embed today's client. It then goes without the five items until the module exists.
- Until the module exists, the headset rule (P-PRIV-1) depends on the officer, and a tampered browser is held only by the server's judgement of answers and its watch on the call.
- The module needs its own tests and release path. They are not planned or costed yet.
