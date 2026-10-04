import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    globalSetup: ['tests/global_setup.ts'],
    // One shared test database: run files one at a time, truncate between tests.
    fileParallelism: false,
    pool: 'forks',
    testTimeout: 20_000,
    hookTimeout: 60_000,
    env: { NODE_ENV: 'test' },
    // AdonisJS loads config/, start/ and controllers with its own dynamic
    // import(). Left external, those calls hit Node's native loader, which
    // (Node 22.18+ strips types) loads .ts but cannot map "#start/env" ->
    // start/env.ts. Inlining the framework routes those imports through Vite,
    // so app code and framework share one module graph.
    server: { deps: { inline: [/@adonisjs\//, /@poppinss\//] } },
    coverage: {
      provider: 'v8',
      include: ['app/**/*.ts', 'config/tokens.ts', 'start/routes.ts'],
      reporter: ['text', 'json-summary'],
      thresholds: { lines: 85, branches: 75, functions: 85, statements: 85 },
    },
  },
})
