# Running Samjha on one laptop for the finale

On finale day the live check, including the phone call, runs on one laptop. Vercel keeps serving the keyless app, which is the fallback. Once the landing page merges, the landing page is at `/` and the app at `/demo`; until then the app is at `/`. The decision is recorded in `docs/adr/0014-finale-runs-on-a-laptop-vercel-is-the-front-door.md`. This guide covers the laptop side only. Do not change hosted settings on Vercel from here.

Two processes run on the laptop, each behind its own Cloudflare quick tunnel:

| Process | Local port | Tunnel used by |
|---|---|---|
| Production app (Next.js) | 3000 | The browser on stage |
| Phone worker | 8787 | Plivo webhooks and the audio stream |

Why the worker is a separate long-running process: [adr/0013-production-voice-and-trust-boundaries.md](adr/0013-production-voice-and-trust-boundaries.md). How the phone channel works: [../src/telephony/AGENTS.md](../src/telephony/AGENTS.md).

## 1. Prerequisites

- Node 24 or newer. `npm run doctor` checks it (`MIN_NODE_MAJOR` in `scripts/doctor.mjs`). CI and the Dockerfile use Node 26.
- `npm install` in the repository, which also points git at `.githooks/`.
- cloudflared: `brew install cloudflared`.
- envkit, with this repository resolving to the Samjha project. Check with `envkit project` and list what is set with `envkit ls` (names only).

Run `envkit run -- npm run doctor` once everything is installed. The report shows variable names and whether they are set.

## 2. Environment variables

All variables go through envkit. Secrets are set by the person who holds them, in their own terminal, with `envkit set KEY -m "purpose"`. Never paste a secret into chat, a doc, a commit or a shell history. Never create or read a `.env` file for this.

| Variable | Read by | Secret | What it does |
|---|---|---|---|
| `SARVAM_API_KEY` | app, worker | yes | Speech to text, text to speech, secondary LLM. |
| `OPENAI_API_KEY` | app, worker | yes | Meaning check and recogniser fallback on the app. On the worker, speech for lines with no recorded clip. |
| `OPENAI_MODEL` | app | no | Grading model. Optional. |
| `SESSION_SECRET` | app, worker | yes | HMAC secret for session tokens and call tickets. Must be the same value for both. |
| `MOCK` | app, worker | no | `1` ignores every key. Leave unset or `0` for the live run. |
| `STAGE_APP_URL` | app, worker | no | The HTTPS app tunnel address. Set by the stage launcher. |
| `TEL_WORKER_URL` | app | no | The worker tunnel address. Set by the stage launcher. |
| `TEL_WORKER_KEY` | app, worker | yes | Any long random value, the same on both. Unset, the worker's `/tel/call` routes do not exist. |
| `TEL_OFFICER_CODE` | app | yes | Opens the officer callback queue and case follow-ups. Choose a separate code from `TEL_WORKER_KEY`. |
| `TEL_PUBLIC_URL` | worker, `tel:call` | no | The HTTPS address Plivo reaches. Signatures are checked against it. Set by the stage launcher. |
| `PLIVO_AUTH_ID` | worker, `tel:call` | yes | Plivo account id. |
| `PLIVO_AUTH_TOKEN` | worker, `tel:call` | yes | Plivo auth token. Verifies webhook signatures. |
| `PLIVO_FROM_NUMBER` | worker, `tel:call` | no | The Indian number rented on the account. |
| `CALL_TEST_TO` | worker, `tel:call` | yes (personal data) | The one phone a call may ring. |
| `TEL_STRICT_STREAM` | worker | no | `1` refuses an audio stream whose upgrade Plivo did not sign. It worked behind a tunnel on 13 December 2026. |
| `TEL_FLOW` | worker | no | `signing` makes an unnamed call run the signing check. Optional. |
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` | app, worker | token only | Shared Upstash REST store. Use the same database in both processes. |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | app, worker | token only | Alternative names for the same store when the KV pair is unset. |
| `TEL_TTS_MODEL`, `TEL_TTS_VOICE` | worker | no | Worker speech voice. Optional. |
| `PORT` | worker | no | Changes the port when the worker runs by itself. The stage launcher uses 8787. |

With both pairs unset, each process uses its own memory. A partly set pair or an unreachable Redis endpoint refuses the action. Phone records appear in the app when both processes share Redis and a stable `SESSION_SECRET` for record verification. Non-secret values can be set by anyone, for example `envkit set TEL_STRICT_STREAM=1 -m "refuse unsigned streams"`.

## 3. Start and check the stage

In one terminal, keep the launcher running:

```sh
envkit run -- npm run stage:start
```

The launcher builds the production app and starts both processes and both tunnels. Open the app address it prints on the stage device. In another terminal, run:

```sh
envkit run -- npm run stage:ready
```

Readiness checks that the app and worker can be reached through the tunnels, verifies that the app can authenticate to the worker, checks both speech credentials, carrier configuration and the selected store, and reports the remaining outbound calls. Run a separate test call to verify that Plivo accepts the credentials and reaches the phone. A quick tunnel changes its address when restarted, has no uptime guarantee and does not support server-sent events.

For a keyless application smoke test on the same machine:

```sh
node scripts/e2e.mjs http://127.0.0.1:3000
```

## 4. The Plivo application

Agree with the phone lane owner before touching the Plivo console. They own the number and its application.

If inbound calls to the number are part of the show, set the Plivo application to:

- Answer URL: `{TEL_PUBLIC_URL}/tel/answer/hi`, method POST (`bho` or `mai` in place of `hi` for another language).
- Hangup URL: `{TEL_PUBLIC_URL}/tel/hangup`, method POST.

An outbound call carries its own answer address, so a call placed from the app or `tel:call` needs no change in the console.

## 5. Test call

A real call costs money and rings a real phone. Place one only when asked. It rings only `CALL_TEST_TO`:

```sh
envkit run -- env TEL_PUBLIC_URL=https://YOUR-WORKER-TUNNEL.trycloudflare.com npm run tel:call -- hi
```

Use the current worker address printed by the launcher. Then ring it from the app's setup screen through the app tunnel.

## 6. Keep the laptop awake

In a separate terminal, for the whole session:

```sh
caffeinate -dis
```

Keep the laptop on power and the lid open.

## Pre-stage checklist

- [ ] `envkit run -- npm run doctor` shows the live-stage keys.
- [ ] `envkit run -- npm run stage:ready` reports ready and enough calls remain.
- [ ] The app opens through its tunnel on the stage browser.
- [ ] Plivo answer and hangup URLs match, if inbound calls are used, and the phone lane owner agreed.
- [ ] One test call to `CALL_TEST_TO` passed today.
- [ ] `caffeinate -dis` is running, power is plugged in, notifications are off.
- [ ] The Vercel app (`/demo`, or `/` before the landing page) opens on a second device, ready as the fallback.

## Recovery

**A tunnel or process died.** The launcher stops the other processes. Run the launcher and readiness check again, then open the new app address. Update the Plivo application if inbound calls are part of the show. Memory starts empty on restart. With shared Redis, the worker can resume a retained call when it has the same public address and signing secret.

**Nothing recovers in a minute.** Switch to the fallback.

## Fallback

Open the app on the Vercel deployment (`/demo`, or `/` before the landing page) and play the recorded conversation. It needs no keys, no laptop process and no tunnel. The phone call is replaced by the simulated call (`npm run tel:sim` prints one with no keys).
