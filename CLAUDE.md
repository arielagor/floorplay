# CLAUDE.md

@AGENTS.md

The rules in AGENTS.md apply in full. These are additions for Claude Code sessions.

## Before you start

- Run `docker ps --filter name=floorplay-pg` and `pnpm db:up` if it is not running. Do not start, stop or reset any other container.
- Check `git status`. Do not build on top of someone else's uncommitted work without saying so.

## Plan, then change

For anything larger than a one-file fix, write the plan in a short message first: which package owns the change, which tests prove it, and what could break. Domain change first, then api, then web.

## Verification is part of the change

A change is not done until you have run, in this order, and read the output of:

1. `pnpm --filter <package> typecheck`
2. `pnpm --filter <package> test` (and dependents: `pnpm exec turbo run test --filter='...[HEAD]'`)
3. For UI changes, `pnpm --filter @floorplay/web build`, plus a look at the page in a browser with the API running.

Paste the counts you saw (for example "api: 55 passed"), not a summary.

## Tool habits that matter here

- Edit files with the edit/write tools, not shell redirection or heredocs.
- Long-running servers (`node ace serve`, `next start`) go in the background, and are stopped when you finish.
- A flaky test is a bug report. Rerun it to measure (for example 10 runs), then fix the cause; do not retry until green.

## Review

Before handing work back, go through REVIEW-CHECKLIST.md and say which items applied.
