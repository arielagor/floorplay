import { afterAll, beforeAll, expect, it } from 'vitest'
import { api, bootApp, shutdownApp } from './helpers/app.js'

beforeAll(async () => {
  await bootApp()
})
afterAll(async () => {
  await shutdownApp()
})

it('serves /health without auth', async () => {
  const res = await api('GET', '/health', { token: null })
  expect(res.status).toBe(200)
  expect(res.body).toEqual({ ok: true })
})
