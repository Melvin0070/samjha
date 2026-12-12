# 0009. A shared store on Upstash Redis, in memory when there is no key

Applies to the finale build. A pilot revisits it with the lender's hosting rules.

## Context

Until now the server held no state. The session travels in a signed token (ADR 0001), and the loans are code. The one piece of memory, `src/app/api/_lib/session-store.ts`, lives in a single process. On the hosted app a request may land on another instance, where an old token is accepted unchecked and a released session could release again.

Four finale items in `specs/finale.md` need state that outlives a request and is seen by every instance:

- The compliance view reads sealed records by branch and product.
- A helpline case is filed on one request and read on a later one.
- The identity check holds a reference photo and two short voice clips for the length of a session.
- The private call is driven by webhooks that arrive minutes after the check.

The app must still boot and finish the flow with no keys (ADR 0004).

## Decision

1. The store is Upstash Redis, added to the hosted project through the Vercel Marketplace, which sets its environment variables.
2. One server-only store interface has two adapters. The Redis adapter is used when its variables are set. An in-memory adapter is used when they are not. A missing key never throws at startup.
3. What moves into the store: sealed records, helpline cases, the latest head and the released flag of each session, and the identity references of a live session.
4. What stays out: session state stays in the signed token, loans stay in code, and `src/core/` reads no store.
5. Identity references are written with a time to live and deleted when the session ends. Sealed records hold results and hashes, never an image or a clip.
6. Counts in the compliance view are computed by reading records. There is no second copy to drift.

## Alternatives closed

- **Postgres on Neon.** It fits the full product better: profiles, numbered attempts and queries by branch. It needs a schema and migrations, and nothing in the finale needs a join. It is the likely choice for a pilot.
- **Files or object storage.** No atomic "release once", and no time to live.
- **Staying stateless.** The compliance view and cases cannot be built on it.

## Consequences

- The store makes the replay and double-release checks hold across instances, which they do not today.
- Every record in it is a demonstration (R-REL-4). No real borrower data goes in.
- Reading every record to count works at demo size only.
- The in-memory adapter forgets on restart. The keyless demo seeds its records at start and labels them as seeded.
- Where the Redis instance runs is a choice made when it is created. It is not an answer to hosting in India.
- One more service can fail on stage. `specs/finale.md` gate G11 tries the story with the store switched off.
