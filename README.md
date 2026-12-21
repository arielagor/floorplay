# floorplay

> **Self-made work sample, not production code, built Oct 2026 by Ariel Agor directing Claude Code. Synthetic ad-server; no real platform integration.**
>
> No employer, client or real ad platform is involved. Nothing here has run in production. What went wrong while building it is in [BUILD-LOG.md](BUILD-LOG.md); the commands and output behind every number below are in [VERIFY.md](VERIFY.md).

A small TypeScript monorepo for one ad-ops job: an operator writes **floor-price rules** per segment (device, geo, genre, demand partner), previews a **plan** that diffs those rules against what the ad server currently has, and applies it through a **background job** that retries the ad server safely.

Rules are operator intent. Nothing reaches the ad server until a plan is previewed and applied, and a plan that cuts a floor sharply or deletes one needs someone with approval rights.

It is the same job as the Go sample in `../work-sample-go`, rebuilt in a different stack (pnpm + Turborepo, Next.js App Router, AdonisJS 6, Lucid, VineJS, Postgres 16, Vitest).

## What is in it

```
apps/web          Next.js 16 operator console (App Router, server components, server actions)
apps/api          AdonisJS 6 REST API, Lucid models + migrations, VineJS validators, apply worker
packages/domain   shared types and pure logic: segments, money, diff, conflicts, guardrails, backoff
.githooks         pre-commit: turbo typecheck, then tests for affected packages
.github/workflows CI: lint, typecheck, tests with coverage thresholds, build, pnpm audit, gitleaks
```

### packages/domain (pure, no I/O)

- Money is integer micros (`$4.50` CPM is `4_500_000`), so no float arithmetic touches a floor.
- `computePlan(rules, floors, guardrails)` returns ordered ops (create / update / delete), each with a plain-English reason, a percent change and any approval reasons. Default guardrails: a cut of more than 20%, a raise of more than 100%, or any delete needs approval; more than 50 ops in one plan is blocked.
- Conflicts (`duplicate` rules on one segment, `ambiguous_overlap` between two wildcard rules that both match a segment) block the plan instead of guessing which rule wins.
- Floors set by hand on the ad server (not `managedBy: floorplay`) are never touched; the plan lists them as "left alone" with the reason.
- A fingerprint of the floors the plan read, so the worker can refuse to write if the ad server moved after approval.
- Full-jitter exponential backoff, honouring a capped `Retry-After`.

### apps/api (AdonisJS 6)

| Route | Scope | Notes |
|---|---|---|
| `GET/POST /rules`, `GET/PATCH/DELETE /rules/:id` | `rules:read` / `rules:write` | PATCH needs `expectedVersion` (optimistic concurrency, 409 on mismatch) |
| `GET /ad-server/floors` | `rules:read` | the mock ad server's current state |
| `POST /plans`, `GET /plans`, `GET /plans/:id` | `plans:create` / `rules:read` | diff of active rules vs mock ad-server state |
| `POST /plans/:id/apply` | `plans:apply` (+ `plans:approve` for flagged ops) | requires `Idempotency-Key`; replays return the same job with `Idempotent-Replayed: true`; same key, different body is 422 |
| `GET /jobs/:id`, `GET /audit` | `rules:read`, `audit:read` | audit is keyset-paged |

- **Auth stub with scoped tokens.** Bearer tokens are matched by SHA-256 digest against `API_TOKEN_GRANTS` (scopes + publishers). Each route names the one scope it needs. The dev console token cannot approve; the approver token cannot edit rules. A resource owned by another publisher is a 404, not a 403. In a real deployment the grant would come from a verified JWT's claims.
- **Apply worker.** Polls `apply_jobs`, claims with `FOR UPDATE SKIP LOCKED`, re-checks the fingerprint before the first write, retries each ad-server call on 429/5xx with jittered backoff, checkpoints per op so a crashed job resumes without redoing applied ops, reclaims stale locks, and parks a job as `dead` after max attempts.
- **Mock ad-server adapter** behind an interface, with an injectable fault rate that returns 429 (with `Retry-After`) and 503.
- **Events.** `EventProducer` / `EventConsumer` interfaces shaped like Kafka (topic, partition key = publisher id, consumer groups), with an in-memory implementation. The file header in `app/services/events/bus.ts` says where a KafkaJS producer and consumer plug in.
- **Audit.** Append-only `audit_events`; a Postgres trigger rejects UPDATE and DELETE.

### apps/web (Next.js App Router)

- `/rules`: rules for the publisher, filterable by device / geo / genre / partner / status (wildcard rules stay visible under a filter, since they apply there), with the live ad-server floor next to each rule and "set by hand" marked.
- `/rules/new`, `/rules/:id/edit`: the editor validates on the client with the same domain functions the API uses, then again on the server; API field errors map back onto fields; a stale edit shows who changed the rule.
- `/plans/:id`: the diff (action, segment, now, after, change, why, review), conflicts, the "left alone" list, and an apply form. The idempotency key is minted on the server at render, so a double submit queues one job. The page refreshes itself while the job runs.
- `/audit`: who did what, newest first, paged.
- Loading, error (with retry), empty and not-found states. Labelled fields with `aria-describedby` hints and errors, focus moves to the first bad field, a skip link, a scroll region for the wide table on small screens. The API token stays on the server (`server-only`); the browser never sees it.

## Run it

Needs Node 22+, pnpm 12, Docker.

```sh
pnpm install                     # also points git at .githooks
pnpm db:up                       # Postgres 16 on localhost:5545 (container floorplay-pg)
cp apps/api/.env.example apps/api/.env
pnpm --filter @floorplay/api exec node ace generate:key
pnpm db:migrate
pnpm --filter @floorplay/api seed   # demo publisher "northpoint": 5 rules, 4 ad-server floors
cp apps/web/.env.example apps/web/.env.local
pnpm dev                         # api on :3333, web on :3000
```

Then open http://localhost:3000. With the default console token, applying a plan that needs approval is refused with a 403 by design; set `API_TOKEN=dev-approver-token` in `apps/web/.env.local` to act as the approver.

Checks: `pnpm lint`, `pnpm typecheck`, `pnpm test` (the API suite needs Postgres up), `pnpm test:coverage`, `pnpm build`.

Stop and restart the database: `pnpm db:down` / `pnpm db:up`. Data persists in the container until it is removed.

## Numbers (from VERIFY.md)

| Package | Tests | Statements | Branches | Functions | Lines |
|---|---|---|---|---|---|
| packages/domain | 58 | 99.43% | 99.2% | 97.22% | 100% |
| apps/api | 56 | 98.05% | 88.65% | 98.11% | 98.93% |
| apps/web | 52 | 97.99% | 88.39% | 98.59% | 99.52% |

## Not done, on purpose

- No real identity provider. Tokens are a stub shaped like JWT claims.
- No outbox. Events are published after the DB commit, so a crash between the two loses the event. The Go sample shows the transactional outbox; here it is noted, not built.
- No Kafka, GCP deploy, metrics or tracing.
- One worker loop in the API process. Several would be safe (`SKIP LOCKED` is tested with two), but there is no separate worker deployment.
- The UI was checked against an accessibility checklist by hand and with Testing Library role queries, not with an automated audit tool or a screen reader.
- `pnpm audit --prod` reports one moderate advisory, GHSA-6qvv-pj99-48qm (open redirect in `response.redirect().back()`). The vulnerable code is in `@adonisjs/http-server`, which is installed at the patched 7.8.1; the advisory also flags `@adonisjs/core` below 7.3.1, so it stays listed until a major upgrade to AdonisJS 7. The API never calls `redirect()`. CI fails on high severity, so this one is left visible rather than ignored.

## Guardrails for agents working in this repo

[CLAUDE.md](CLAUDE.md) and [AGENTS.md](AGENTS.md) set the working rules, [REVIEW-CHECKLIST.md](REVIEW-CHECKLIST.md) is what a reviewer checks, and the pre-commit hook enforces the typecheck and affected tests. Decisions are in [docs/decisions/](docs/decisions/).

## License

Copyright (c) 2026 Ariel Agor. Shown as a work sample. All rights reserved: no licence is granted to copy, modify or redistribute this code.
