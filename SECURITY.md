# Security

## Reporting

Please report vulnerabilities privately through GitHub's "Report a vulnerability" form on this repository (Security tab), not in a public issue. We aim to reply within a few days.

## Scope notes

- API keys (`SARVAM_API_KEY`, `OPENAI_API_KEY`) are read on the server only and never reach the browser (R-RUN-4).
- Session state is an HMAC-signed token. Set `SESSION_SECRET` in any real deployment; the built-in development secret is for local use only.
- Release is decided server-side from the signed token and the hash-chained ledger (R-REL-2). Client-side checks are convenience only.
- The repository holds no real borrower data. The seed borrower is illustrative; do not submit real personal or loan data in issues, evals or pull requests.
