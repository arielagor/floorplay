# Review checklist

For a human reviewer or an agent reviewing a diff. Work through the sections that apply; say which ones did not.

## Correctness

- [ ] Business logic changed in `packages/domain`, not duplicated in an app.
- [ ] Money stays in integer micros end to end. No `parseFloat` on a floor.
- [ ] Every new or changed behaviour has a test that would fail without the change.
- [ ] Error paths are tested, not only the happy path (409 version conflict, 422 validation, 403 scope, 404 other publisher).
- [ ] Concurrency: anything that reads then writes the same row uses a transaction with `forUpdate()`, or a unique constraint plus a retry or replay on violation.

## Safety of floor changes

- [ ] Nothing writes to the ad-server adapter outside the apply worker.
- [ ] Guardrail changes (`DEFAULT_GUARDRAILS`) are deliberate, explained in the commit, and covered by domain tests.
- [ ] Floors not managed by floorplay are still left alone.
- [ ] Apply stays idempotent: same key replays, same key with a different body is refused.
- [ ] Retries only on 429 / 5xx, with backoff and a cap. No unbounded loops.

## Security

- [ ] Each new route has exactly one scope, the narrowest that works, with an auth test.
- [ ] Publisher scoping: queries filter by the caller's publisher; foreign ids return 404.
- [ ] Input validated with VineJS at the boundary. Route ids constrained to UUID.
- [ ] No secrets in the diff. `.env.example` holds placeholders or digests only.
- [ ] Web: the API token and raw API responses stay on the server.
- [ ] New dependencies are justified and `pnpm audit --prod` is clean at high.

## Data

- [ ] Schema changes are a new migration with a working `down()`.
- [ ] `migration:fresh` runs twice in a row cleanly (every api test run starts with it, against a database the last run left migrated).
- [ ] No UPDATE or DELETE on `audit_events`.

## UI

- [ ] Loading, empty and error states exist for any new data view.
- [ ] Every input has a visible label; errors are tied to fields with `aria-describedby`; focus moves to the first error.
- [ ] Works at 375px wide without horizontal page scroll (wide tables scroll inside their own region).
- [ ] One accent colour; red only for errors and approval-required.

## Process

- [ ] Typecheck, lint (`--max-warnings 0`) and affected tests were run and the output was read.
- [ ] No `--no-verify`, or the commit message says why.
- [ ] BUILD-LOG.md updated if something failed in a way worth remembering.
