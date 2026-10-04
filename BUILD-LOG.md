# Build log

What actually went wrong while building this, in order, with how it showed up and what fixed it. Built 2026-10-03/04 by Ariel Agor directing Claude Code. Nothing here is reconstructed from memory: each entry comes from a command output or test failure in the session.

## Bugs in the code, caught by checks

1. **Concurrent apply with one Idempotency-Key created a race (real bug).** The API test "collapses concurrent duplicate requests into one job" fires six simultaneous `POST /plans/:id/apply` calls with the same key. First run: 54/55 passed, and that test got one `202` and five `409 E_PLAN_NOT_PENDING`. The first request moved the plan to `applying`; the others saw a non-pending plan before they could find the first job by key. Fix in `plan_service.ts`: look the key up before the status check, and if the insert loses the race (unique violation, or the plan turned non-pending under the row lock) re-read the winner by key and replay it. Rerun 10 times in a row: 10/10 green.

2. **`migration:fresh` failed on its second run.** The audit migration creates a trigger function `audit_events_immutable()`. `migration:fresh` drops tables, not functions, so the next run failed with `function "audit_events_immutable" already exists with same argument types`. It only shows up from the second test run onwards. Fix: `CREATE OR REPLACE FUNCTION`, and `down()` drops the trigger and function explicitly.

3. **The demo seeder crashed** with `Cannot read properties of undefined (reading 'trim')`: rules were created without `genre` / `demandPartner`. `tsc` reports the same thing as TS2345. I ran the seeder before typechecking; the commit hook would have blocked it. Fix: pass `'*'` for the wildcard dimensions.

4. **Accessibility defect caught by a component test.** `PlanDiff` had two regions both named "What will change" (the section and the table's scroll container), so `getByRole('region', { name: ... })` found two. Screen reader users would hear the same landmark twice. Renamed the scroll region "Planned changes table".

4a. **The worker's poll loop swallowed errors.** Found while reading the coverage report for the final check: lines 119-133 of `apply_worker.ts` were uncovered, and they held `this.drain().catch(() => {})`. If Postgres went away, the worker would stop applying plans and log nothing. Fix: `start(pollMs, onError)`, wired to the AdonisJS logger in `start/worker.ts`, with a test that a failing poll is reported and polling continues.

## Wrong tests

5. **Domain test regex was wrong, not the code.** 57/58 on the first domain run: `expected 'Lowers the floor 30%, more than the 20% allowed without approval.' to match /30% .* 20%/`. The message has a comma straight after `30%`, so the literal space in the pattern never matched. Fixed the test to `/30%.*20%/`.

## Tooling and setup

6. **`create-adonisjs` rejected `--no-install`** (`Unknown flag "--install"`). Checked `--help`; v2.4.1 has no install toggle. Scaffolded the API starter kit in a scratch directory with `--pkg=npm`, then copied only what was needed into `apps/api`.

7. **pnpm 12 blocks dependency build scripts by default.** `ERR_PNPM_IGNORED_BUILDS` for `@swc/core` (needed by the AdonisJS assembler), and later for `unrs-resolver` (pulled in by eslint-config-next). Allowed `@swc/core` explicitly; denied `unrs-resolver`, which ships prebuilt bindings as optional dependencies. Both are in `pnpm-workspace.yaml` with a comment.

8. **The commit hook refused the first commit.** The local commit gate runs the workspace tests. The API package was still the scaffold (named `adon6`, test script `node ace test` with Japa) and it failed. Rather than bypass the hook, I replaced Japa with Vitest so the whole repo uses one test runner, and committed domain and API together once both were green.

9. **AdonisJS under Vitest could not find `start/env.js`.** `Error: Cannot find module '.../apps/api/start/env.js' imported from .../config/app.ts`. AdonisJS loads `config/` and `start/` with its own dynamic `import()`. Left external, those calls hit Node's native loader, which (Node 22.18+ strips types) can load `.ts` but does not map the `#start/env` import alias to `start/env.ts`. Fix: `server.deps.inline` for `@adonisjs/*` and `@poppinss/*` in `apps/api/vitest.config.ts`, so framework and app share Vite's module graph. Explained in a comment there.

10. **Turborepo wrote an `AGENTS.md` on its own** when it detected an AI agent running it. Set `"agentGuidance": false` in `turbo.json` so the repo's agent instructions are the ones written on purpose.

11. **Lint failures.** API: 14 `unicorn/no-await-expression-member` errors, 1 in app code (fixed) and 13 in tests (rule turned off for `tests/**`, where `(await request()).body` is the idiom). Web: 6 warnings for deliberately unused `_prevState` action parameters; added `argsIgnorePattern: '^_'`. All packages now lint with `--max-warnings 0`.

12. **Web coverage was under threshold (73% statements).** The server actions in `lib/actions.ts` had no tests. Added action tests (validation, redirect, 409/422 mapping, tampered ids, idempotency key) and API-client route tests. Now 97.99%.

13. **Web tests were slow (43 s).** Every file ran in jsdom. Pure `lib/` tests now declare the node environment; the suite runs in about 6 s.

14. **`pnpm audit` found a high-severity advisory in production dependencies:** GHSA-qxc2-j82w-r537, `@faker-js/faker` 9.9.0 (pulled in by `@adonisjs/lucid` for model factories). This app defines no factories and never imports faker. Added a pnpm override to `^10.5.0` (resolved 10.6.0); all 165 tests still pass and `pnpm audit --prod --audit-level high` is clean. Two findings remain and are accepted, see VERIFY.md.

15. **Design check found a third colour.** The success notice used a green border, alongside the blue accent and the red reserved for errors. Folded into the accent and removed the token.

## Not bugs, but cost time

- **Browser smoke test tooling.** In the automation browser, clicking an input by element reference did not focus it, and screenshots timed out after server-action redirects. The tab reported `document.hidden: true`, so Chrome was throttling it as a background tab. The server answered the same pages in about 50 ms (checked with curl). Worked around with coordinate clicks and reading the DOM directly. Not an app defect, but it means the narrow-viewport check was done from CSS, not from a screenshot.
- **The live apply hit no faults.** The dev mock ad server fails 25% of calls, but the one live apply happened to get five clean responses. Retry behaviour (429 with Retry-After, 503 with backoff, give-up, dead job) is covered by the worker tests, not by that run.
