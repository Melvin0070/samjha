# 0002. Cascaded pipeline over speech-to-speech

Superseded by [0005](0005-guarded-realtime.md).

## Context

Samjha serves Hindi, Bhojpuri and Maithili speakers. No speech provider supports Bhojpuri ASR or TTS, so Bhojpuri is transcribed as Hindi codemix (Sarvam `saaras:v4`) and spoken back with a Hindi voice. The product also needs an auditable text transcript of every turn (R-REC-1). Hold-to-talk makes button release the end of the turn.

## Decision

Use a cascade: ASR, then deterministic grading and a meaning check, then scripted or LLM text, then TTS. Do not use a speech-to-speech model or a voice-agent framework.

## Consequences

- Each stage is swappable and testable on text, which is what the evals do.
- The transcript is a first-class artefact that can be hashed and shown to the officer.
- Button release removes the need for voice-activity detection or turn-taking logic, so a framework adds nothing.
- Latency is the sum of stages; fixed lines use pre-rendered audio to hide it.
- Errors in ASR flow downstream, which is why the number parser must tolerate Hindi spellings of dialect words.
