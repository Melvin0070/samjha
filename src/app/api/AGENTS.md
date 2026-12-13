# src/app/api

Routes. The server is the judge: no fact passes and no loan is released on anything the client claims.

- Verify the session token before reading it. Session state travels in the token. The server keeps only what one process needs to refuse a replay; a phone call's state is in the store (`src/app/api/_lib/store.ts`).
- `/api/release` re-checks the signature, the ledger and the pass count itself (R-REL-2). Do not trust a client flag.
- Request and response shapes live in `src/lib/api-types.ts`. Changing one is a contract change: update `specs/design.md`.
- Keys are read here and never sent to the browser. The server exchanges the WebRTC offer itself (R-RUN-4).
- Read the Next.js guide for route handlers in `node_modules/next/dist/docs/` before changing a route. This version differs from older ones.
- A route change needs a route test beside it, and `node scripts/e2e.mjs http://127.0.0.1:3000` against a running app.
