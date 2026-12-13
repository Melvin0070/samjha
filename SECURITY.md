# Security

## Reporting

Please report vulnerabilities privately through GitHub's "Report a vulnerability" form on this repository (Security tab), not in a public issue. We aim to reply within a few days.

## Scope notes

- API keys (`SARVAM_API_KEY`, `OPENAI_API_KEY`) are read on the server only and never reach the browser (R-RUN-4). So are the phone worker's secrets, `PLIVO_AUTH_TOKEN` and `TEL_WORKER_KEY`. `CALL_TEST_TO` is a person's phone number: treat it as personal data.
- Session state is an HMAC-signed token. Set `SESSION_SECRET` in any real deployment. Without it each process makes a random secret, so sessions end on a restart and the phone worker cannot check the app's tokens.
- Release is decided server-side from the signed token and the hash-chained ledger (R-REL-2). Client-side checks are convenience only.
- The repository holds no real borrower data. The seed borrower is illustrative; do not submit real personal or loan data in issues, evals or pull requests.
