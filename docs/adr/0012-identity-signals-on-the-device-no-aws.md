# 0012. Identity signals on the device; no AWS

Applies to the finale build. Supersedes ADR 0010. The plan for a pilot is unchanged: under the lender's own identity rules.

**Amended on 13 December 2026.** ADR 0013 rules out the speaker model that point 5 needed, so one voice throughout and the officer's voice are not in the finale.

## Context

- ADR 0010 chose AWS Rekognition for the face match and the mouth check, and AWS Face Liveness for liveness. On 12 December 2026 the team has no AWS account set up for it: no keys and no identity pool in Mumbai, both listed in `specs/finale.md` as needed before the build. The liveness component also brings a large package tree.
- With those services every frame of her face goes to a cloud. P-SAFE-4 and P-ID-7 want as little of her face as possible to leave the phone.
- The identity signals were always advisory. A failed one sends the session to branch review and never blocks a loan (ADR 0007, P-ID-6).
- For a real lender, a comparison of her face may run only under the lender's own identity rules (P-ID-13): against the photo it holds, as a video identity check does, or as Aadhaar face authentication through its own licence. Neither of those is AWS.

## Decision

1. No AWS service is used.
2. **Liveness and mouth movement run in the browser**, on MediaPipe's Face Landmarker served from our own origin. The server draws the challenge and the moments it wants measured. The browser returns measurements for those moments (how far her mouth opened, which way her head turned). It returns no verdict and no image.
3. **The server still judges what it can see itself.** The random phrase is graded on the server from her audio, as any answer is. The mouth-opening measurements for an answer are compared on the server with the loudness of the clip the server received for that answer.
4. **Face match** stays behind the identity provider seam described in `specs/design.md`, and no adapter of ours compares faces in a cloud. The finale shows the keyless path as it is: the record says the face was not matched. An on-device comparison may replace that only after a trial, and the trial needs a model and a package that the team approves first.
5. **One voice, and the officer's voice** stay as ADR 0010 planned them and are tried after liveness: a diarising recogniser given two known speakers. Its error on short Hindi, Bhojpuri and Maithili answers is still not measured.
6. The three rules of ADR 0010 stand. A failed or uncertain signal goes to people. Each signal is named on screen and in the record for what it checks. Nothing is kept but results and hashes.

## What this does not prove

- A measurement made in a browser can be faked by a tampered browser. That is true of every client-side check in a web app (ADR 0008); the Android module is where a client can be attested. So a signal from the device can flag a session for review and can never clear one.
- Mouth movement that follows loudness is not lip reading. A person mouthing in time with another speaker could pass it. It is named mouth movement, never lip sync.
- With no face match, the finale does not show that she is the person on the lender's photo.

## Alternatives closed

- **AWS Rekognition and Face Liveness.** No account in time, and her frames leave the phone.
- **Another cloud face service.** The same objection, and none is the lender's own rail.
- **Building Aadhaar face authentication.** Only a body licensed by UIDAI may call it, as `specs/finale.md` already says.

## Consequences

- Item 6's "done when" lines in `specs/finale.md` change: liveness and mouth movement on the device, and the face match shown as not checked unless the trial passes.
- There is no cloud cost per check for identity. The AWS prices in `docs/pitch-sources.md` are kept as the alternative that was not taken.
- One new browser dependency, the MediaPipe vision tasks package and its model file, is added only with the team's yes.
