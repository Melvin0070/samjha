# Running Samjha on one laptop for the finale

On finale day the live check, including the phone call, runs on one laptop. Vercel keeps serving the keyless app, which is the fallback. Once the landing page merges, the landing page is at `/` and the app at `/demo`; until then the app is at `/`. The decision is recorded in `docs/adr/0014-finale-runs-on-a-laptop-vercel-is-the-front-door.md`. This guide covers the laptop side only. Do not change hosted settings on Vercel from here.

Two processes run on the laptop, each behind its own Cloudflare quick tunnel:

| Process | Command | Port | Tunnel used by |
|---|---|---|---|
| The app (Next.js) | `envkit run -- npm run dev` | 3000 | The browser on stage |
| The phone worker | `envkit run -- npm run tel:worker` | 8787 | Plivo (webhooks and the audio stream) |

Why the worker is a separate long-running process: [adr/0013-production-voice-and-trust-boundaries.md](adr/0013-production-voice-and-trust-boundaries.md). How the phone channel works: [../src/telephony/AGENTS.md](../src/telephony/AGENTS.md).

## 1. Prerequisites

- Node 24 or newer. `npm run doctor` checks it (`MIN_NODE_MAJOR` in `scripts/doctor.mjs`). CI and the Dockerfile use Node 26.
- `npm install` in the repository, which also points git at `.githooks/`.
- cloudflared: `brew install cloudflared`.
- envkit, with this repository resolving to the Samjha project. Check with `envkit project` and list what is set with `envkit ls` (names only).

Run `npm run doctor` once everything is installed.

## 2. Environment variables

All variables go through envkit. Secrets are set by the person who holds them, in their own terminal, with `envkit set KEY -m "purpose"`. Never paste a secret into chat, a doc, a commit or a shell history. Never create or read a `.env` file for this.

| Variable | Read by | Secret | What it does |
|---|---|---|---|
| `SARVAM_API_KEY` | app, worker | yes | Speech to text, text to speech, secondary LLM. |
| `OPENAI_API_KEY` | app, worker | yes | Meaning check and recogniser fallback on the app. On the worker, speech for lines with no recorded clip. |
| `OPENAI_MODEL` | app | no | Grading model. Optional. |
| `SESSION_SECRET` | app, worker | yes | HMAC secret for session tokens and call tickets. Must be the same value for both. |
| `MOCK` | app, worker | no | `1` ignores every key. Leave unset or `0` for the live run. |
| `TEL_WORKER_URL` | app | no | The worker's address, so the setup screen can ring the phone. |
| `TEL_WORKER_KEY` | app, worker | yes | Any long random value, the same on both. Unset, the worker's `/tel/call` routes do not exist. |
| `TEL_PUBLIC_URL` | worker, `tel:call` | no | The https address Plivo reaches the worker at, with no trailing slash. Signatures are checked against it. |
| `PLIVO_AUTH_ID` | worker, `tel:call` | yes | Plivo account id. |
| `PLIVO_AUTH_TOKEN` | worker, `tel:call` | yes | Plivo auth token. Verifies webhook signatures. |
| `PLIVO_FROM_NUMBER` | worker, `tel:call` | no | The Indian number rented on the account. |
| `CALL_TEST_TO` | worker, `tel:call` | yes (personal data) | The one phone a call may ring. |
| `TEL_STRICT_STREAM` | worker | no | `1` refuses an audio stream whose upgrade Plivo did not sign. It worked behind a tunnel on 13 December 2026. |
| `TEL_FLOW` | worker | no | `signing` makes an unnamed call run the signing check. Optional. |
| `TEL_TTS_MODEL`, `TEL_TTS_VOICE` | worker | no | Worker speech voice. Optional. |
| `PORT` | worker | no | Changes the worker port from 8787. Leave unset. |

Non-secret values can be set by anyone, for example `envkit set TEL_STRICT_STREAM=1 -m "refuse unsigned streams"`.

## 3. Start the app

In terminal 1:

```sh
envkit run -- npm run dev
```

Smoke check it in another terminal:

```sh
node scripts/e2e.mjs http://127.0.0.1:3000
```

## 4. Start the worker

In terminal 2:

```sh
envkit run -- npm run tel:worker
```

It prints one line with its port, public address, carrier (`plivo` or `key not set`), speech and whether calls from the app are on. Check it with:

```sh
curl http://127.0.0.1:8787/healthz
```

## 5. Open the two tunnels

In terminals 3 and 4:

```sh
cloudflared tunnel --url http://localhost:3000
cloudflared tunnel --url http://localhost:8787
```

Each prints an `https://….trycloudflare.com` address. A quick tunnel gets a new address every time it starts, so every step below that uses an address must be repeated after any tunnel restart.

## 6. Point the worker and the app at the tunnels

1. Set the worker's public address to the worker tunnel, with no trailing slash: `envkit set TEL_PUBLIC_URL=https://<worker-tunnel> -m "worker tunnel"`.
2. Set the app's worker address to the same tunnel: `envkit set TEL_WORKER_URL=https://<worker-tunnel> -m "worker tunnel"`. Pointing it at `http://127.0.0.1:8787` also works, since the app and worker share the laptop.
3. Make sure `TEL_WORKER_KEY` is set (the key holder runs `envkit set TEL_WORKER_KEY`).
4. Restart the worker (Ctrl-C in terminal 2, then the command again). Restart the app too if `TEL_WORKER_URL` changed. The tunnels keep running, so their addresses do not change.
5. Confirm the worker's start line shows the tunnel address and `fromApp` on.

## 7. The Plivo application

Agree with the phone lane owner before touching the Plivo console. They own the number and its application.

If inbound calls to the number are part of the show, set the Plivo application to:

- Answer URL: `{TEL_PUBLIC_URL}/tel/answer/hi`, method POST (`bho` or `mai` in place of `hi` for another language).
- Hangup URL: `{TEL_PUBLIC_URL}/tel/hangup`, method POST.

An outbound call carries its own answer address, so a call placed from the app or `tel:call` needs no change in the console.

## 8. Test call

A real call costs money and rings a real phone. Place one only when asked. It rings only `CALL_TEST_TO`:

```sh
envkit run -- npm run tel:call -- hi
```

Then ring it from the app's setup screen through the app tunnel.

## 9. Keep the laptop awake

In terminal 5, for the whole session:

```sh
caffeinate -dis
```

Keep the laptop on power and the lid open.

## Pre-stage checklist

- [ ] `npm run doctor` passes and the branch is up to date.
- [ ] `envkit ls` shows every variable in section 2 that the live run needs.
- [ ] App is up and `node scripts/e2e.mjs http://127.0.0.1:3000` passes.
- [ ] `curl http://127.0.0.1:8787/healthz` answers and shows the carrier key is set.
- [ ] Both tunnels are running, and the app opens through its tunnel on the stage browser.
- [ ] `TEL_PUBLIC_URL` and `TEL_WORKER_URL` match the current worker tunnel, with no trailing slash.
- [ ] The worker was restarted after the last address change.
- [ ] Plivo answer and hangup URLs match, if inbound calls are used, and the phone lane owner agreed.
- [ ] One test call to `CALL_TEST_TO` passed today.
- [ ] `caffeinate -dis` is running, power is plugged in, notifications are off.
- [ ] The Vercel app (`/demo`, or `/` before the landing page) opens on a second device, ready as the fallback.

## Recovery

**A tunnel died.** Start it again. It gets a new address. For the worker tunnel, redo section 6 (set `TEL_PUBLIC_URL` and `TEL_WORKER_URL`, restart the worker, and the app if needed), and update the Plivo application if inbound calls use it. For the app tunnel, open the new address in the stage browser.

**The worker died.** Run `envkit run -- npm run tel:worker` again and check `/healthz`. The tunnel and its address survive, so nothing else changes. A call in progress is lost. Start a new one.

**The app died.** Run `envkit run -- npm run dev` again and rerun the smoke check.

**Nothing recovers in a minute.** Switch to the fallback.

## Fallback

Open the app on the Vercel deployment (`/demo`, or `/` before the landing page) and play the recorded conversation. It needs no keys, no laptop process and no tunnel. The phone call is replaced by the simulated call (`npm run tel:sim` prints one with no keys).
