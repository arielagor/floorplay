# 2026-10-04: Stack and scope for the TypeScript work sample

## Context

A work sample for a full-stack role whose stack is TypeScript, Next.js, AdonisJS, Postgres and GCP. The job it models (operator floor-rule playbooks, plan, review, apply) is the same one the Go sample covers, so the two can be compared directly.

## Decisions

1. **pnpm workspaces + Turborepo**, three packages: `packages/domain`, `apps/api`, `apps/web`. Domain logic is shared, not copied, so the console validates with exactly what the API enforces.
2. **AdonisJS 6, not 7.** The brief named 6. Consequence: one moderate advisory (GHSA-6qvv-pj99-48qm, open redirect in `@adonisjs/http-server`) is only patched in 7.x. This API never redirects, so it is accepted and recorded in VERIFY.md.
3. **Vitest everywhere, including the AdonisJS app** instead of the Japa runner the starter kit ships. One runner and one coverage tool across the repo. Cost: AdonisJS packages must be inlined in Vitest (see BUILD-LOG #9).
4. **Real Postgres in tests**, a separate `floorplay_test` database migrated from zero each run, files run serially. Slower than mocks, but the race in BUILD-LOG #1 and the trigger issue in #2 only show up against a real database.
5. **Apply runs as a Postgres-backed job queue** (`apply_jobs`, `FOR UPDATE SKIP LOCKED`) inside the API process, not a separate queue service. Enough to show retries, backoff, checkpoints and stale-lock recovery without adding infrastructure.
6. **Kafka is an interface plus an in-memory bus**, no broker. The outbox is not built here (the Go sample has one); the README says so.
7. **Smaller scope, everything green**, over more features with gaps: no real auth provider, no deploy, no metrics.

## Status

Accepted.
