# 0014. The finale runs on a laptop; Vercel is the front door

Date: 13 December 2026. Status: accepted.

It settles, for the finale only, where the worker of ADR 0013 runs. A host in India stays the plan after it. The landing page and the `/demo` address arrive with pull request 53; until that merges the app is at `/`. On 13 December at 12:00 the hosted app still had its speech and model keys, so it was not yet keyless.

## Context

The phone worker (ADR 0013) needs an always-on process that Vercel functions do not give. A small host in India would cost a few dollars a month but needs an account, setup and a rehearsal on finale day. The phone channel has already passed real calls through a Cloudflare quick tunnel from a laptop.

## Decision

For the finale, the full stack (the Next.js app with real keys and the phone worker) runs on one team laptop, reached through Cloudflare quick tunnels. Vercel serves a landing page at `/` and the keyless app at `/demo`, so mentors can always try the check and the recorded conversation is the fallback if the laptop drops. The steps are in `docs/local-deploy.md`.

## Consequences

- A quick tunnel's address changes on every restart, so `TEL_PUBLIC_URL`, `TEL_WORKER_URL` and the Plivo application addresses are reset after each restart.
- The live phone line works only while the laptop, both processes and the tunnels are up. Judges dialling outside that window reach nothing.
- No hosting cost and no new account. A permanent host for the worker stays open for after the finale.

## Alternatives not chosen

- A small always-on host in India (DigitalOcean Bangalore or Lightsail Mumbai, about $6 to $7 a month): no restarts to chase, but setup and a rehearsal on finale day.
- The whole phone channel inside Vercel functions: the stream ends at 300 seconds on this plan and the reconnect path is unproven on a real call.
- A named Cloudflare tunnel with a fixed address: needs a domain on Cloudflare the team does not have ready.
