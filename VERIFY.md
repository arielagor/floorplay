# Verification record

Every number in README.md comes from the commands below, run on 2026-10-04 on Windows 11 (Git Bash), from the repo root unless stated. Output is trimmed to the lines that matter; nothing is paraphrased.

## Environment

```
$ node -v; pnpm -v; docker exec floorplay-pg postgres --version
v22.20.0
12.9.1
postgres (PostgreSQL) 16.15 (Debian 16.15-1.pgdg13+2)
```

Postgres ran in `floorplay-pg` on localhost:5545 (`pnpm db:up`). No other container was started, stopped or modified.

## 1. Install

```
$ pnpm install --frozen-lockfile
Lockfile is up to date, resolution step is skipped
Done in 53ms using pnpm v12.9.1
```

## 2. Lint, typecheck, tests with coverage, build (what CI runs), uncached

```
$ pnpm exec turbo run lint typecheck test:coverage build --force
@floorplay/domain:test:coverage:  Test Files  4 passed (4)
@floorplay/domain:test:coverage:       Tests  58 passed (58)
@floorplay/domain:test:coverage: All files       |   99.43 |     99.2 |   97.22 |     100 |
@floorplay/web:test:coverage:  Test Files  8 passed (8)
@floorplay/web:test:coverage:       Tests  52 passed (52)
@floorplay/web:test:coverage: All files          |   97.99 |    88.39 |   98.59 |   99.52 |
@floorplay/api:test:coverage:  Test Files  5 passed (5)
@floorplay/api:test:coverage:       Tests  56 passed (56)
@floorplay/api:test:coverage: All files          |   98.05 |    88.65 |   98.11 |   98.93 |

 Tasks:    12 successful, 12 total
Cached:    0 cached, 12 total
  Time:    33.451s
exit 0
```

Columns are statements / branches / functions / lines. Coverage thresholds fail the run if missed: domain 90/85/90/90, api 85/75/85/85, web 80/75/80/80. Lint runs `eslint . --max-warnings 0` in each package. The build includes `node ace build` for the API and `next build` for the web app:

```
Route (app)
┌ ○ /
├ ○ /_not-found
├ ƒ /audit
├ ƒ /plans
├ ƒ /plans/[id]
├ ƒ /rules
├ ƒ /rules/[id]/edit
└ ƒ /rules/new
```

Both builds were also run without `apps/api/.env` / `apps/web/.env.local` present, as on CI: `node ace build` exit 0, API smoke test 1/1 passed.

## 3. The race fix is stable

The concurrency test that caught the real bug (BUILD-LOG #1), rerun ten times:

```
$ cd apps/api; for i in 1..10: npx vitest run tests/plans.test.ts -t "concurrent duplicate"
race test: 10/10 passed
      Tests  1 passed | 13 skipped (14)
```

## 4. Dependency audit

```
$ pnpm audit --prod --audit-level high          # the CI gate
1 vulnerabilities found
Severity: 1 moderate
exit 0

$ pnpm audit                                     # everything, for the record
│ high     │ braces vulnerable to stack-exhaustion denial of service through deeply nested patterns │
│ Paths    │ apps__web>eslint-config-next>@next/eslint-plugin-next>fast-glob>micromatch>braces │
│ moderate │ @adonisjs/http-server has an Open Redirect vulnerability │
│ Paths    │ apps__api>@adonisjs/core │
2 vulnerabilities found
exit 1
```

Accepted, with reasons:

- **braces (high, GHSA-vfj7-8cjw-p6xm):** dev-only (lint tooling), no patched version published. Not shipped.
- **@adonisjs/http-server open redirect (moderate, GHSA-6qvv-pj99-48qm):** fixed only in AdonisJS 7; this sample is on 6 by brief. The API returns JSON and has no redirect (`grep -rn redirect apps/api/app` finds nothing).

Fixed: **@faker-js/faker (high, GHSA-qxc2-j82w-r537)** via a pnpm override, see BUILD-LOG #14.

**2026-12 re-audit.** Advisories published after October broke the gate: two critical and one high in `next` 16.0.0-16.4.0, plus seven `next` moderates fixed in 16.4.5. Fixed by bumping `next` and `eslint-config-next` 16.3.8 -> 16.5.3, and by same-major overrides for transitive moderates in `qs` (^6.16.1) and `semver` (^7.8.6, ^6.3.2). `pnpm audit --prod --audit-level high` exits 0 again. Three moderates remain, all `@adonisjs/http-server` 7.x (two open-redirect advisories and one ReDoS). They are fixed only in AdonisJS 7, accepted for the reason above.

## 5. Secrets

**gitleaks: not run locally.** It is not installed on this machine, and pulling its container image is a download I did not have approval to make in this session. The CI job runs it over full history (`docker run ghcr.io/gitleaks/gitleaks:latest git /repo`). To run it locally:

```
docker run --rm -v "$PWD:/repo" ghcr.io/gitleaks/gitleaks:latest git /repo --redact --verbose
```

Stand-in run instead, a pattern sweep over every tracked and unignored file (Stripe, AWS, GitHub, Slack, Google keys, private keys, JWTs, long `key/secret/password/token = ...` literals):

```
$ git ls-files --cached --others --exclude-standard | grep -v pnpm-lock.yaml | xargs grep -nIE "<patterns>"
(no matches)
$ git ls-files ... | grep -E "(^|/)\.env($|\.local)"
(no matches)
```

The committed `.env.example` and `apps/api/.env.test` hold SHA-256 digests of the literal dev/test token strings, not secrets.

## 6. Pre-commit hook

```
$ git config core.hooksPath
.githooks
```

With only root files changed, typecheck runs and no package tests are selected (`No tasks were executed`), exit 0.

With a deliberate type error added to `packages/domain/src/money.ts` (`export const brokenProbe: number = 'not a number'`), then removed:

```
$ sh .githooks/pre-commit
@floorplay/domain:build: src/money.ts(12,14): error TS2322: Type 'string' is not assignable to type 'number'.
hook exit 2

$ pnpm exec turbo run test --filter='...[HEAD]' --dry-run=json   # with a change in packages/domain
affected: @floorplay/api#test, @floorplay/domain#build, @floorplay/domain#test, @floorplay/web#test
```

The hook ran for real on commit `e521b64` ("Running test in 4 packages", 4 successful).

## 7. Live smoke test (API + web + Postgres)

The API ran with `node ace serve` (worker on, mock fault rate 0.25) and the web app with `next start` against the seeded `floorplay` database, driven in Chrome.

| Step | Result |
|---|---|
| `/rules/new`, Geo `U1`, CPM `4.555`, submit | "Fix the highlighted fields."; Geo: "Geo must be a two-letter country code (e.g. US) or *."; CPM: "Enter a CPM in dollars, like 4.50 (up to two decimals)."; focus on Geo. No request sent. |
| Fix to `US` / `kids` / `3.25`, submit | Redirect to `/rules?saved=created`, "Rule created. Preview a plan...", 6 of 6 rules |
| `/rules?genre=sports` | "4 of 6 rules": both sports rules plus the two genre-wildcard rules that also apply there |
| Preview plan | "2 to add, 2 to change, 1 to remove. 2 need approval." news +10.0% within guardrails; sports $5.00 to $3.00 -40.0% Needs approval; mobile/GB remove Needs approval; kids and sports/pubmatic add; ctv/CA left alone ("set by hand on the ad server") |
| Apply as the console token (no `plans:approve`) | Approval checkbox required (`form.checkValidity()` false until ticked). After ticking: inline "Not allowed with this console's token: 2 change(s) exceed guardrails; applying them needs the plans:approve scope." |
| `POST /plans/:id/apply` twice, approver token, same `Idempotency-Key` | Both `202`, same job id `dc94b021-...` |
| Job | `done`, 5 ops `applied`; ad server now has kids $3.25, news $4.40, sports $3.00, sports/pubmatic $6.50; mobile/GB gone; hand-set ctv/CA $2.00 untouched |
| `/audit` | 14 events, newest first: `plan.applied` (worker for yield-lead), `plan.apply_requested` ("2 guardrail-exceeding change(s) approved by yield-lead"), `plan.created`, `rule.created` (web-console), seed rows |

Not verified live: the 375 px layout (the automation window could not be resized and the tab was throttled as hidden; checked from CSS: wide tables scroll in their own region, form grid collapses to one column under 600 px), and retries (the five live calls drew no faults; retries are covered by `tests/worker.test.ts`).

## 8. CI on GitHub

The workflow ran on GitHub Actions on 2026-10-04 and passed: run 37188446612 for commit `fdde32f`, including the Postgres-backed api tests, `pnpm audit --prod` and gitleaks (the step section 5 could not run locally). Before publishing, gitleaks was also run locally in Docker: no leaks in the 4 commits of history; the 7 working-tree hits were all in gitignored files (`apps/api/.env`, `apps/web/.next/`).

`pnpm audit --prod` passes at the high-severity threshold and reports one moderate advisory, GHSA-6qvv-pj99-48qm. See README.md, "Not done, on purpose".

## Database lifecycle

```
pnpm db:down     # docker compose stop postgres   (container kept, data kept)
pnpm db:up       # docker compose up -d postgres  (same data)
```
