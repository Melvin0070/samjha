# Docs index

Read the smallest file that answers your question.

| You want to know | Read |
|---|---|
| The whole idea in plain words, with the life of one loan from both sides | [overview.html](overview.html) |
| What the product is, end to end, and what is built | [product.md](product.md) |
| What the code must do, by requirement ID | [../specs/requirements.md](../specs/requirements.md) |
| How it is built, and where planned work attaches | [../specs/design.md](../specs/design.md) |
| What to build next, and who builds it | [../specs/split.md](../specs/split.md), then [../specs/tasks.md](../specs/tasks.md) for the full list |
| Run the whole thing on one laptop for the finale, with tunnels and the phone worker | [local-deploy.md](local-deploy.md) |
| What the screens look like and why: tokens, parts, rules | [design/system.md](design/system.md) |
| Landing page design research, checklist audit and rejected mocks | [design/landing/README.md](design/landing/README.md) |
| What the app must be at the end of the finale day | [../specs/finale.md](../specs/finale.md) |
| Which lane you are in, what it owns and what to build first | [../specs/lanes/](../specs/lanes/) and [../specs/lanes.json](../specs/lanes.json) |
| Where a figure, price or rule comes from | [pitch-sources.md](pitch-sources.md) |
| 2026 provider, transport, privacy and pilot research | [voice-research-2026.md](voice-research-2026.md) |
| Target workflow and acceptance gates | [../specs/production-workflow.md](../specs/production-workflow.md) |
| Mentor and jury rehearsal checklist | [finale-validation.md](finale-validation.md) |
| How correctness is measured | [../evals/README.md](../evals/README.md) |
| How to work in this repository | [../AGENTS.md](../AGENTS.md) and [../CONTRIBUTING.md](../CONTRIBUTING.md) |

## Decisions

| Record | Decision |
|---|---|
| [0001](adr/0001-stateless-signed-session.md) | The session travels in a signed token; the server holds no state. |
| [0002](adr/0002-cascaded-pipeline-over-speech-to-speech.md) | A cascaded speech pipeline. Superseded by 0005. |
| [0003](adr/0003-deterministic-parser-plus-llm-meaning-check.md) | A deterministic number parser plus a meaning check. |
| [0004](adr/0004-keyless-mode-is-first-class.md) | The app runs fully with no keys. |
| [0005](adr/0005-guarded-realtime.md) | A realtime voice model that speaks but never decides. |
| [0006](adr/0006-server-watch-on-the-call.md) | The server watches the call and stops speech that is not its lines. |
| [0007](adr/0007-people-decide.md) | People decide; nothing automated blocks her or chases her. |
| [0008](adr/0008-web-app-now-android-module-for-a-pilot.md) | A web app through the finale; an Android module inside the lender's app for a pilot. |
| [0009](adr/0009-a-shared-store-on-upstash-redis.md) | A shared store on Upstash Redis; in memory when there is no key. |
| [0010](adr/0010-identity-signals-from-hosted-services-for-the-finale.md) | For the finale, identity signals come from hosted services, each named for what it checks. Superseded by 0012. |
| [0011](adr/0011-the-phone-channel-on-plivo-with-our-own-orchestrator.md) | The phone channel is Plivo, a live audio stream and our own orchestrator; no model speaks on the line. Amended by 0013 and 0014 on where it runs. |
| [0012](adr/0012-identity-signals-on-the-device-no-aws.md) | On-device advisory identity, not AWS biometric services. |
| [0013](adr/0013-production-voice-and-trust-boundaries.md) | One judge, constrained speech, separate media runtime, durable authority and demo-only release. |
| [0014](adr/0014-finale-runs-on-a-laptop-vercel-is-the-front-door.md) | The finale runs on one laptop behind quick tunnels; Vercel serves the landing page and the keyless app. |
| [0015](adr/0015-painted-village-design-system.md) | One design system for every screen: painted village scenes with paper panels. Replaces NeoPOP. |
