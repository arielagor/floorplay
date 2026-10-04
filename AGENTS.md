# AGENTS.md

Rules for any coding agent (Claude Code, Codex, Cursor, others) working in this repo. Humans: same rules.

## What this repo is

A pnpm + Turborepo monorepo. `packages/domain` holds pure rule/plan logic shared by `apps/api` (AdonisJS 6, Postgres via Lucid) and `apps/web` (Next.js App Router). Read README.md first.

## Commands

| Task | Command |
|---|---|
| Install (also enables .githooks) | `pnpm install` |
| Database up / down | `pnpm db:up` / `pnpm db:down` (Postgres 16, localhost:5545) |
| Everything CI runs | `pnpm exec turbo run lint typecheck test:coverage build` |
| One package | `pnpm --filter @floorplay/<domain|api|web> <script>` |
| Affected tests only | `pnpm exec turbo run test --filter='...[HEAD]'` |
| New migration | `pnpm --filter @floorplay/api exec node ace make:migration <name>` |

The api tests need Postgres up. They migrate `floorplay_test` from zero on every run and never touch `floorplay`.

## Where things go

- **Business rules live in `packages/domain`, and only there.** Validation, diffing, conflicts, guardrails, money and backoff are pure functions with unit tests. The API and the web console both call them; neither re-implements them. If you find yourself writing a percent-change or a segment match in an app, move it to domain.
- **Money is integer micros.** Never a float, never dollars in storage or on the wire. Convert at the UI edge with `parseCpmToMicros` / `formatCpm`.
- **Every API route names exactly one scope** in `start/routes.ts`. A new route without a scope is a bug. Prefer the narrowest existing scope; add a new one to `packages/domain/src/scopes.ts` only with a test in `apps/api/tests/auth.test.ts`.
- **Writes that move floors go through a plan.** No endpoint may call the ad-server adapter directly except the apply worker.
- **Audit is append-only** (a trigger enforces it). Never add an UPDATE or DELETE on `audit_events`.
- **Request bodies are validated with VineJS** in `app/validators`, then checked against the domain rules.
- **The web app's API token is server-only.** Anything that imports `lib/api.ts` must run on the server. Never pass the token, or a raw API error body, to a client component.

## How to work

1. Read the code you are changing and its tests before editing.
2. Change behaviour together with its test. A bug fix starts with a failing test that reproduces it.
3. Run the affected package's typecheck and tests before saying a change works. The pre-commit hook runs them anyway; do not rely on it to find out.
4. Report what you ran and what it printed. If you did not run something, say so. Never write "tests pass" from memory.
5. Add a line to BUILD-LOG.md when something fails in a way worth remembering: what broke, how it showed up, the fix. Do not tidy failures out of it.

## Never

- Never commit `.env`, `.env.local`, tokens or keys. `.env.example` files hold placeholders and digests only.
- Never bypass the pre-commit hook (`--no-verify`) without saying why in the commit message.
- Never weaken a coverage threshold, a lint rule or a guardrail to get green. Fix the cause or ask.
- Never add a dependency without saying why in the commit message, and run `pnpm audit --prod` after.
- Never edit an applied migration. Add a new one.
- Never touch other Postgres containers on the machine; this repo's is `swivel-ts-pg` on 5545.
