# 0010. Identity signals from hosted services for the finale

Applies to the finale build only. The plan for a pilot is unchanged: self-hosted models, under the lender's own identity rules.

## Context

The identity design in `specs/design.md` names four signals: a face match, lip sync, the officer's enrolled voice, and one voice throughout. Two were planned on self-hosted models, an audio-visual sync model and a speaker-embedding model, because no cloud service offers them. Azure and Amazon have withdrawn their voice-ID products (`docs/pitch-sources.md`).

Self-hosted models cannot run inside the hosted web app, and a second service is one more thing to fail on stage. On 7 December 2026 the team decided that all of these must be real in the finale: face match, the random phrase, a liveness check, lip movement, one voice throughout, and the officer enrolled.

## Decision

| Signal | Finale stand-in | What it does not prove |
|---|---|---|
| Face match (P-ID-2, P-ID-5) | AWS Rekognition `CompareFaces` in the Mumbai region, against the reference photo and the officer's enrolled face. | Nothing new; this is the planned adapter. |
| Liveness (P-ID-14) | AWS Face Liveness with AWS's own camera component, once per check. The server reads the result from AWS. | That the same person stays for the whole check. The face match at server-picked turns covers that. |
| Mouth movement (P-ID-3) | Rekognition `DetectFaces` on a few frames from each answer's window; her mouth must be seen both open and closed. | That the sound and the lips match. A person mouthing while another speaks would pass this signal. It is named mouth movement, never lip sync. |
| One voice, and the officer's voice (P-ID-9, P-ID-5) | OpenAI's diarising recogniser, given two known speakers: the officer's enrolment clip and her first graded answer. A segment labelled as the officer, or as neither, voids the attempt. | It is a speaker-labelling recogniser, not a speaker-verification product. Its error rate on short Hindi, Bhojpuri and Maithili answers is not measured. |

Three rules hold for every stand-in:

1. The server judges. The browser sends frames and audio and never a verdict.
2. A failed or uncertain signal sends the session to branch review or asks her again. It never blocks or fails a loan on its own (ADR 0007, P-ID-6).
3. Each is named on screen and in the record for what it checks.

The liveness component brings a large package tree and needs an identity pool so the browser can stream to AWS. The team approved both.

## Before it is wired in

A short trial runs first: about twenty short clips in two voices through the recogniser, and the mouth check on frames from the stage phone. What each gets wrong, the length a reference clip must have, and what AWS and OpenAI keep on their side are written into this record. When a signal voids honest answers in the trial, it only flags for review in the finale.

## Consequences

- Her face goes to AWS and her voice to OpenAI, outside India for OpenAI. Sessions stay marked as demonstrations (R-REL-4).
- A reference photo and two voice clips are held in the store for the session and deleted when it ends (ADR 0009). No template or voice print is kept (P-SAFE-4).
- The reference photo on stage is taken at setup and stands in for the photo a lender holds. A face comparison against anything else stays out (P-ID-13).
- The cost per check rises above the planned figure, because the mouth check reads frames on every answer. It is costed after the trial.
- None of this is a claim about a pilot. The pitch says the finale uses hosted stand-ins.
