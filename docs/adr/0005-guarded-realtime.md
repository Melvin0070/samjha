# 0005. Guarded realtime voice

Supersedes 0002.

## Context

The hold-to-talk cascade in 0002 kept figures exact and the transcript auditable, but it was a voice form with a button, not a conversation. A speech-to-speech model gives turn-taking and interruption for free, yet our own measurement on an earlier project (Pramaan, Hindi figures over phone-grade audio) found a realtime model acting alone got 32–39% of spoken values wrong, against 3–8% for transcribe-then-parse.

## Decision

Use a realtime speech model for the conversation and keep every decision outside it.

- The browser connects to `gpt-realtime-2.1` over WebRTC. Turn detection stays on; automatic replies are off.
- When her turn ends, the browser cuts her answer from its own microphone buffer and posts it to `/api/turn`. Two recognisers from different vendors transcribe it; the fact can move forward only if both readings would be graded the same way; otherwise she is asked to say it again, with neither figure named. An earlier draft offered both figures ("870 or 817?"); red-teaming showed that leaks the answer whenever one recogniser happens to hear the right figure.
- The server returns the lines to speak. The model is handed those lines and nothing else about the loan.
- The model's output transcript is checked against the lines it was handed (figures, weekday, wording); a fault stops the speech and the pre-rendered line plays.
- Recognisers get no key terms. Priming them with the expected figure made them "hear" it.

## Consequences

- The model can be swapped, or replaced by text-to-speech plus our own turn detection, without touching grading, the ledger or the evals.
- The server stays stateless: audio goes browser to model directly, and the server only forwards one SDP offer.
- Each answer costs two transcriptions and waits for both. The slower one sets the delay before Samjha may speak.
- The clip start is found from the microphone's own loudness, bounded by the event's arrival time and by when Samjha went quiet. The threshold is untested in the field.
- An open microphone at a group meeting hears other people. A voided attempt drops that fact to hold-to-talk; that is a mitigation, not a fix.
- Without a realtime key there is no live conversation, only recorded ones.
