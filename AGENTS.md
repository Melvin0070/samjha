<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Samjha agent rules

- Read `specs/requirements.md` and `specs/design.md` first. Contracts live in `src/core/types.ts`, `src/providers/types.ts`, `src/lib/api-types.ts`; do not change them without updating the spec.
- `src/core/` is pure: no network, no `process.env`, no clock reads inside reducers.
- The app must boot and complete the flow with no `.env` and no keys. A missing key selects the keyless fallback; it never throws at startup.
- Keys are server-side only. Never import a provider adapter into a client component.
- Every test and eval case cites a requirement ID (e.g. `R-GRADE-3`).
- Style: `for...of` over `.forEach`, no barrel files, no nested ternaries, named constants for magic numbers, top-level regex literals, no `console.log`, throw `Error` objects. Comments only for non-obvious why.
- Commits: Conventional Commits, no attribution trailers.
