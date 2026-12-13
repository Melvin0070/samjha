# Lane: Record

> **Status on 13 December 2026. Held by Melvin. The order of work is in [split.md](../split.md); this brief holds the detail and the traps.** Piece 7 is built, as R-GUARD-9 and R-GUARD-10. Nothing else below is. Piece 4 (old tokens refused across instances) is dropped for the finale. Piece 9 (camera identity) moved to the Check lane. Line numbers are from 12 December and some have moved.

By the end of 13 December 2026 this lane makes five things true. The hosted app keeps its state in Upstash Redis and still runs in memory with no key. A session releases once, whichever instance answers. Every finished check is a sealed record that says how long it took. A read-only compliance page counts those records by branch and product. A complaint spoken in the app becomes a case with a reference number, a desk and a date. In Round 1 this is build depth (the data and the fallbacks behind the APIs, 50%) and live reliability (20%). In Round 2 it is technical depth and risks. Written on 12 December 2026 against the code of that day; where this brief and `specs/finale.md` disagree, that file wins.

## Start here

Read in this order.

1. `specs/finale.md`: "Re-locked on 12 December 2026", items 5, 4, 6 and 10, gates G2, G9 and G11. It decides scope.
2. `docs/adr/0009-a-shared-store-on-upstash-redis.md`: what moves into the store and what stays in the token.
3. `src/app/api/_lib/store.ts` and `src/app/api/_lib/store.test.ts`: the seam you complete. The interface and the memory adapter are built; `getStore()` and `storeKind()` always answer memory today.
4. `src/app/api/_lib/session-store.ts`: the per-process memory that replay and release-once rest on today. It is the Check lane's file.
5. `src/app/api/release/route.ts`: your route. It has no test beside it yet.
6. `src/core/ledger.ts` and `src/lib/token.ts`: the hash chain and the seal a record is built from. Read only.
7. `src/components/ResultScreen.tsx` and `src/components/SamjhaApp.tsx`: where a check ends on screen, and the one shared file that registers a new screen.
8. `src/app/api/AGENTS.md`, `docs/adr/0007-people-decide.md`, `docs/adr/0012-identity-signals-on-the-device-no-aws.md`.

Commands that show the state today:

- `npm run check` runs lint, types, tests and evals. `npm run lane` sorts your branch's files by lane. `npm run doctor` says which keys this checkout has, by name only.
- `npx vitest run src/app/api/_lib/store.test.ts` is the store's contract in nine cases.
- `npm run dev`, open port 3000, play a recorded conversation, release, release again. Then `curl -s localhost:3000/api/health`: it does not mention the store yet.
- `node scripts/e2e.mjs http://127.0.0.1:3000` runs the whole flow. Lines 61 and 62 assert that a second release is refused.

## Order of work

Each piece follows spec, evidence, code, scorecard (`.claude/skills/spec-change/SKILL.md`). A `P-` ID becomes `R-` in the pull request that builds it. Hours are for one person with an agent.

**Must be merged for the stage: 1 to 6. In scope and opened in questions: 7 and 8. After the cut line: 9 and 10.**

1. **`record/store-status-contract`** (0.5 h, contract, lands first). The health answer and the first screen can name the store. `HealthResponse.providers` in `src/lib/api-types.ts` gains `store`; `ProviderName` in `src/providers/types.ts` gains `upstash` and `memory`; `src/components/providerLabels.ts` gains one `LAYERS` row and two names. `src/components/SetupScreen.tsx` already renders every `LAYERS` row, so it needs no edit. `src/app/api/health/route.ts` adds the store beside `providerStatus()`. IDs: R-RUN-3. Evidence: a health route test, "R-RUN-3: with no store variables the store layer reads memory and key not set". With piece 2 it lets the health screen of gate G8 say which store is live.
2. **`record/redis-adapter`** (3 h). Redis behind `Store`, chosen when `KV_REST_API_URL` and `KV_REST_API_TOKEN` are set (else `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`), memory otherwise, nothing thrown at startup. Plain `fetch`, no new dependency. New file: a Redis adapter beside the store, its name starting with store so the lane owns it. `getStore()` and `storeKind()` in `src/app/api/_lib/store.ts` pick it; add the four names to `.env.example`.
   - Wire shape, read on 12 December 2026 at https://upstash.com/docs/redis/features/restapi: `POST <REST URL>` with header `Authorization: Bearer <token>` and the whole command as one JSON array in the body. Success is HTTP 200 with `{"result": ...}` (null, an integer, a string or an array). Failure is `{"error": "..."}` with 400 (bad or failed command), 401 (bad token) or 405. `/pipeline` and `/multi-exec` take an array of commands and return an array of `{"result"}` or `{"error"}`; a pipeline is not atomic. `WATCH` is not supported over REST. The Marketplace variable names are confirmed at https://upstash.com/docs/redis/howto/vercelintegration.
   - Mapping: `get` is `["GET",k]`; `set` is `["SET",k,v]` plus `"EX",ttl`; `setIfAbsent` is `["SET",k,v,"NX"]` plus `"EX",ttl`, true on `"OK"` and false on null; `del` is `["DEL",k]`; `append` is `["RPUSH",k,v]`; `list` is `["LRANGE",k,start,stop]`; `incr` is `["INCR",k]`, then `["EXPIRE",k,ttl]` only when the result is 1, which keeps the memory adapter's rule that the window starts at the first count. The null reply to a refused `NX` is Redis's own; the Upstash page shows the null shape but not that case, so try it once against the real database before merging.
   - Unreachable: every call has a timeout (a named constant, about 1.5 s). A timeout, a network error, a 401 or a 5xx **fails closed**: the action is refused with a named reason and is never answered from memory, because two stores that disagree can release a loan twice (ADR 0013, point 4). The health answer says the store is unreachable. A 400 is our bug: throw an `Error` carrying Upstash's text.
   - IDs: new rows, next numbers in group STORE (chosen by variables; refused by name when unreachable). Evidence first, in a new test file beside the adapter with a faked `fetch`: "a create-once key posts `["SET","sess:s1:released","1","NX"]` with the bearer token and is true on `{"result":"OK"}`, false on `{"result":null}`"; "when `fetch` rejects or runs past the timeout the caller gets a named refusal, memory is never written, and the store says unreachable". Run the nine cases of the memory suite against a small fake Redis too.
   - Closes: "Upstash Redis through the Vercel Marketplace, with an in-memory store when no key is set"; G2 "the store is in memory"; G11 "With Plivo, the store or the live voice switched off one at a time, the story still reaches a named outcome."
3. **`record/release-once`** (1.5 h, your files only). `src/app/api/release/route.ts` marks a release with `setIfAbsent` on `sess:<id>:released` in place of `markReleased`, so a second instance refuses it. When a configured store cannot be reached the release is refused and says so. With no store key, memory answers as it does today. IDs: R-REL-2, R-STORE-2, and a new row, next number in group REL. Evidence first: the route's first test file, in the style of `src/app/api/ask/route.test.ts`: "a passed token releases once and the same token is then refused as already released"; "after `resetSessionsForTests()`, which is what another instance looks like, the second release is still refused". Closes, from ADR 0009: "The store makes the replay and double-release checks hold across instances, which they do not today." (the release half; piece 4 is the replay half).
4. **`record/session-heads`** (2 h, crosses into Check's routes: put `[cross-lane]` in the title and agree it with Check first). An old token is refused on any instance. New file: store-backed heads beside the store. With no compare-and-swap in `Store` and no `WATCH` over REST, use create-once keys: a turn that moves on from head H creates `sess:<id>:from:<H>`; the caller that creates it wins, and a token whose head already has that key is stale. Call sites: `registerSession` in `src/app/api/session/route.ts`, `isStale` and `advance` in `src/app/api/turn/route.ts`, `isStale` in `src/app/api/realtime/route.ts` and in your release route. Each becomes one awaited call. The call reference, the latest lines and the kept reply stay in `src/app/api/_lib/session-store.ts`: they hold live objects and belong to one process. Closes "Replay protection across instances" in `specs/tasks.md`. Evidence: "two turns sent on one token: the first moves the head, the second is refused, with the process memory cleared in between". If Check is deep in the turn route, this piece moves behind piece 6.
5. **`record/sealed-records`** (3 h, then 0.5 h for the two registering lines). A check that ends is saved once as a sealed record, and the result screen says how long it took. New files: a record module (its name starting with record) under the API's lib folder, and a small elapsed-time component under the compliance components.
   - A record holds: the session id; the loan as the token carried it; branch and product from a seeded lookup by loan id; language; the outcome and review reason; each fact's progress; coaching flags; the whole ledger; its head and the seal from `sealLedgerHead`; when the check started and ended; whether it was a demonstration; whether it is seeded; when it was released, or null.
   - A record never holds: audio, a camera frame, a face template or voice print, the session token, a key or secret, a phone number, an address of the caller, or anything that names an officer.
   - Start and end are the `ts` of the first and last ledger turn. Both are stamped by the server (`src/app/api/session/route.ts:36`, `src/app/api/_lib/turn-engine.ts:265`) and both are inside the hash chain, so no new token field is needed.
   - Saving: one append to a single list under `rec:`, guarded by a create-once key per session and event, so a retry cannot write twice. The release route appends a "released" entry and saves the record itself when none exists. Checks that never reach release (branch review, and later changed and declined) are saved by one line where a turn is committed, in `src/app/api/turn/route.ts`; that line and the two lines that show the time in `src/components/ResultScreen.tsx` are one small `[cross-lane]` pull request.
   - IDs: P-COMP-6 (the stamping half), R-REC-2, and a new row, next number in group REC. Evidence first: "a released session can be read back from the store and `verifyLedger` passes on it"; "the stored JSON has no key named audio, token, officer or phone"; "the same session saved twice is stored once". Closes G9 "The check shows its own elapsed time" and, in story step 9, "how long the check took".
6. **`record/compliance-view`** (4 h, item 5). One read-only page at `/compliance`, read from the store on every request, and a JSON route under `/api/compliance` for the end-to-end script. New files under the compliance app, route and component folders, and a pure counting function beside the record module. Counts are grouped by the status string, so `changed` and `declined` appear the day Check adds them. A column whose data does not exist yet (add-ons not chosen, identity flags) is absent, not zero. Seeded records are built at first read with `createSession` and `appendTurn` and sealed then, never committed as JSON. A link in the header of `src/components/SamjhaApp.tsx` reaches the page (one line), and `scripts/e2e.mjs` gains a few lines.
   - IDs: P-COMP-1, P-COMP-2, P-COMP-4, P-COMP-6, P-CONSENT-5. Evidence first: "passed and branch review at one branch and passed at another give 1 and 1, and 1"; "checks of 180, 240 and 300 seconds give a median of 240"; "one changed word in a stored turn marks that record broken and leaves the others verified"; "the view's JSON names no officer".
   - Closes, from item 5: "One read-only page shows, by branch and product: checks passed, changed, declined and sent to review, add-ons not chosen, coaching flags and identity flags."; "The check just run on stage appears there without a reload trick, and its record verifies on its own."; "Each record shows how long its check took, and the page shows the median."; "No count names an officer."; "Seeded records are labelled as seeded, and every record is labelled a demonstration."
7. **Forbidden asks** (1.5 h, lands in Check's files). "The output guard refuses any spoken line that asks for an OTP, a PIN, money or a payment link. This is built before anything else in the item." The list is a new pure file in the core folder, `speechFault` in `src/core/guard.ts` gains one call, and the cases go in `evals/guard.jsonl`. Check opens it, or you open it as `[cross-lane]` once Check agrees. ID: P-HELP-9. Cases, kind `speech`, expect `fault`, where the ask is in the given line itself: "अपना ओटीपी बताइए।" and "पाँच सौ रुपये इस नंबर पर भेज दीजिए।". Phone needs the same guard for every line a call plays.
8. **`record/helpline-cases`** (5 h, item 4, in the app only). New files: a case module and case lines (names starting with case), a route under `/api/cases`, a screen under the cases components. First request: her complaint, spoken or typed, comes back as a read-back and a draft held under `case:` with a time to live. Second request: her yes files it. The reference comes from `incr`; the due date is the server's clock plus 30 days; the kind picks the desk from a fixed table. The case is appended to her stored record as a `system` turn with `appendTurn`, chained from the record's head and sealed again, so no ledger field is added.
   - IDs: P-HELP-3, P-HELP-8, P-HELP-14 (the routing table). Evidence first: "a typed complaint is not filed until the second request carries her yes"; "harassment goes to the recovery-grievance desk and a complaint to the grievance desk"; "a case that names the desk's own contact goes to the next desk, never to that person"; "a case filed in one request is returned by a later request for the same loan".
   - Closes item 4's lines: "A spoken or typed complaint is read back to her before it is filed, and filed only on her yes."; "Filing returns a reference number, the desk it went to and a due date 30 days later, and she hears all three in her language."; "The case is a signed, chained entry in her record, and it is routed by kind: a complaint to the grievance desk, harassment to the recovery-grievance desk."; "A case never routes to the person it names."; "A case filed on one request is read back on a later one from the hosted app."
   - Limits to state on the screen and in the pull request: it is a demonstration and takes no real calls; the new lines have no recorded audio and no native-speaker review.

**Cut line. Start nothing below until 1 to 8 are merged.**

9. **`record/identity-device`** (stretch, 6 h or more, item 6 as rewritten). Liveness and mouth movement measured in the browser, the random phrase graded on the server, every signal advisory. IDs: P-ID-1, P-ID-3, P-ID-4, P-ID-6, P-ID-7, P-ID-14. The MediaPipe package and its model file are a new dependency: ask the team before adding either. The browser returns measurements, never a verdict or an image. A signal can send a session to branch review and can never clear one. The face match is shown as not checked.
10. **`record/lender-screens`** (stretch, the screens of item 10). Needs Check's product data first. IDs: P-LOAD-*, P-PICK-1, P-PAY-1.

## You own

From `specs/lanes.json`: files in the API's lib folder whose names start with store, record or case; the routes under `src/app/api/` named release, records, cases, compliance and identity; the pages under `src/app/` named compliance and cases; the component folders named compliance, cases and identity; `src/identity/` and `public/identity/`. Requirement groups: REC, REL, RUN, STORE, COMP, ID, LOAD, PICK, PAY, SAFE and the case half of HELP.

## Shared files you will touch

| File | For | Keep it to |
|---|---|---|
| `src/lib/api-types.ts`, `src/providers/types.ts` | Piece 1 | One field and two names, in their own pull request |
| `src/app/api/health/route.ts`, `src/components/providerLabels.ts` | Piece 1 | One line and one row |
| `src/components/SamjhaApp.tsx` | Link to the compliance page; the case screen | One line for the link; one stage kind and one branch for cases |
| `scripts/e2e.mjs` | Pieces 3, 6 and 8 | A block at the end, after the existing asserts |
| `specs/requirements.md`, `specs/design.md`, `specs/tasks.md`, `docs/product.md` | Every piece | Your groups' rows and your sections only |
| `.env.example` | Piece 2 | The four variable names, no values |
| `evals/scorecard.md`, `evals/scorecard.json` | Any eval change | Written by `npm run eval` after the last rebase, never merged by hand |

The `Store` interface is a shared contract: a new method is its own pull request, and pieces 3, 4, 5 and 8 are designed to need none.

## Seams with the other lanes

- **You expose** `getStore()`, `Store`, `STORE_PREFIX` and `storeKind()` from `src/app/api/_lib/store.ts`, and from piece 5 one function that saves a record for a session state.
- **Phone** keeps a call's state under `STORE_PREFIX.call` through the same `Store`. A stream that re-attaches on another instance finds that state only when piece 2 is merged and the variables are set on the hosted project; until then it works on one instance. Phone also calls your save function when she hangs up, with the outcome not finished (R-TEL-17). Tell Phone the hour piece 2 and piece 5 merge.
- **Check, item 1** adds `changed` and `declined` to `SessionStatus` in `src/core/types.ts` as a contract pull request. Your view counts by status string and needs no change. The count of add-ons not chosen needs the name of the field item 1 adds to the session state: ask for it in that contract pull request.
- **The release route** is yours, and item 1 changes what it refuses ("The release route refuses the loan while the insurance is not chosen, whatever the browser sends"). Merge piece 3 first and leave lines 36 to 43, the status and the pass count, as they are. Check then replaces those lines with one call to a pure function in the core folder that returns the reason for refusal or null, as a `[cross-lane]` pull request you review. After that a new refusal rule never touches the route.
- **You need from Check**: a yes on pieces 4 and 7 and on the registering lines of piece 5; and an exported yes-or-no reading from `src/core/grader.ts` for piece 8, in place of a second list of yes-words.
- **You need from the lead**: the Upstash database added to the hosted project in the region of the functions (Mumbai), and `SESSION_SECRET` set there.

## Traps

- `src/app/api/_lib/store.ts:122-129`: `getStore()` builds memory and `storeKind()` returns the literal `"memory"`. Nothing reads an environment variable yet.
- `src/app/api/_lib/session-store.ts` is not yours. The pattern in `specs/lanes.json` is names starting with store, and `scripts/lane-check.mjs` fails a `record/` branch that edits it. Its lines 5 to 8 say what goes wrong across instances.
- `src/app/api/release/route.ts:44-46` and `:56`: `markReleased` and `isKnown` are per-process. On another instance the same token releases again and only `replayCheck: "unavailable"` says so.
- `src/app/api/_lib/guard.ts:6-16`: `guarded` turns any throw into a bare 500. A store failure inside release must come back as a named refusal, not as that 500.
- `src/lib/config.ts:26-33`: with no `SESSION_SECRET` the secret is random per process. A seal made on one instance does not verify on another, and seeded records cannot be committed with a seal.
- Two seals exist. `sealLedgerHead` in `src/lib/token.ts:54-58` (base64url, over `ledger:` plus the head) is the one the release answer and the view carry. `sealLedger` in `src/core/ledger.ts:68-70` (hex, over the bare head) is not used by any route. Records use the first.
- `src/core/ledger.ts:20-39`: a turn's hash covers a fixed list of fields. A field you add to a turn is not in the chain. Put a case's details in the turn's text.
- `src/core/types.ts:26-39`: a `Loan` has no branch and no product. `src/core/types.ts:145`: `SessionStatus` now also has `changed`, `declined` and `not_finished`.
- `src/components/ResultScreen.tsx:51-70`: "Download the record" builds its file in the browser from the view. It is not the stored record.
- `src/app/api/health/route.ts:11`: `mode` is keyed when any provider has a key. With the store among the providers, Redis alone makes it keyed. Nothing in the app reads `mode` today.
- `src/app/api/_lib/store.ts:81`: memory answers null for `get` on a list key. Redis answers a 400 with a wrong-type error. Never use one key both ways.
- `src/app/api/_lib/store.ts:32-33`: memory drops the oldest of 20,000 keys, released marks included.
- Merging to `main` deploys the hosted app. A page that reads the store must be dynamic, or the build serves a frozen copy. Read the route and page guides in `node_modules/next/dist/docs/` first: this Next.js differs from older ones.
- A turn makes one or two store calls once piece 4 lands. Keep them off the path that waits for the recognisers where you can, and report the added time in the pull request.

## Not yours

- `src/core/`, `src/agent/`, `src/client/`, `src/providers/`, the check screens and the routes named turn, session, realtime, ask, tts and samples: the Check lane. The kept reply and the call reference in the session memory stay there.
- `src/telephony/`, the routes under `/api/tel/`, the call panel and anything about Plivo: the Phone lane. So are P-HELP-1 and P-HELP-2, a call that opens a case, and a decision told to her by phone.
- `src/app/api/_lib/rate-limit.ts` is shared and still per-process. `STORE_PREFIX.limit` exists for it. It is not in this lane's order; raise it with the lead if a mentor can exhaust a paid service.
- Items 1, 2, 3, 8 and 11. The near-identical flag (P-COMP-3), numbered attempts (P-COMP-5, P-SAFE-9), any export, sign-in and roles. AWS, any cloud face match, Aadhaar face authentication. The crisis hand-off (P-HELP-18), reminders to the desk, insurance claims.
- Deploying, changing hosted settings, and any paid run. Ask first.
