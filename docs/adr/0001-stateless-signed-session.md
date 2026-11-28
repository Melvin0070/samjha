# 0001. Stateless signed session

## Context

The app must run from `docker compose up` with no database and also on serverless hosting. The browser must not be able to forge progress, because a loan is released only after six server-graded passes (R-FAIL-7, R-REL-2).

## Decision

The server keeps no session state. The whole `SessionState`, including the hash-chained ledger, travels in an opaque token: `base64url(JSON) + "." + base64url(HMAC-SHA256(secret, payload))`. Every route verifies the token, applies one reducer step, and returns a new token. The secret comes from `SESSION_SECRET`, with a development default reported by `/api/health`.

## Consequences

- One code path for Docker and serverless; no storage to provision.
- The client can read its state but cannot change it without invalidating the signature.
- Tokens grow with the ledger; acceptable for six facts and a few retries.
- Replaying an older token is possible; harmless here because release requires a final passed state and nothing is disbursed.
- Secret rotation invalidates open sessions.
