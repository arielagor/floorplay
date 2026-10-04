import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

/**
 * Runs the real migrations (down to zero and back up) against the test
 * database once per test run, through the same `ace` command a deploy uses.
 */
export default function setup() {
  const cwd = fileURLToPath(new URL('../', import.meta.url))
  try {
    execFileSync(process.execPath, ['ace', 'migration:fresh', '--force'], {
      cwd,
      env: { ...process.env, NODE_ENV: 'test' },
      stdio: 'pipe',
    })
  } catch (error) {
    const out = error as { stdout?: Buffer; stderr?: Buffer }
    throw new Error(
      'Could not migrate the test database. Is Postgres up? Run `pnpm db:up` from the repo root.\n' +
        String(out.stdout ?? '') +
        String(out.stderr ?? '')
    )
  }
}
