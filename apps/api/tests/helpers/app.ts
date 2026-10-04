import 'reflect-metadata'
import { Ignitor } from '@adonisjs/core'
import type { ApplicationService } from '@adonisjs/core/types'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'

/**
 * Boots the real AdonisJS application (providers, preloads, routes,
 * middleware, error handler) inside the Vitest worker and serves it on an
 * ephemeral port, so tests exercise the same HTTP stack as production.
 */
const APP_ROOT = new URL('../../', import.meta.url)

const IMPORTER = (filePath: string) => {
  if (filePath.startsWith('./') || filePath.startsWith('../')) {
    return import(new URL(filePath, APP_ROOT).href)
  }
  return import(filePath)
}

let app: ApplicationService | null = null
let httpServer: Server | null = null
let baseUrl = ''

export async function bootApp(): Promise<{ app: ApplicationService; baseUrl: string }> {
  if (app) return { app, baseUrl }

  const ignitor = new Ignitor(APP_ROOT, { importer: IMPORTER })
  app = ignitor.createApp('test')
  app.booting(async () => {
    await import('#start/env')
  })
  await app.init()
  await app.boot()
  await app.start(async () => {})

  const server = await app.container.make('server')
  await server.boot()
  httpServer = createServer(server.handle.bind(server))
  server.setNodeServer(httpServer)
  await new Promise<void>((resolve) => httpServer!.listen(0, '127.0.0.1', resolve))
  baseUrl = `http://127.0.0.1:${(httpServer.address() as AddressInfo).port}`
  return { app, baseUrl }
}

export async function shutdownApp() {
  if (httpServer) await new Promise<void>((resolve) => httpServer!.close(() => resolve()))
  if (app) await app.terminate()
  app = null
  httpServer = null
}

export async function resetDatabase() {
  const { default: db } = await import('@adonisjs/lucid/services/db')
  await db.rawQuery(
    'TRUNCATE floor_rules, ad_server_floors, plans, apply_jobs, audit_events RESTART IDENTITY CASCADE'
  )
}

export interface ApiResponse<T = any> {
  status: number
  headers: Headers
  body: T
}

export async function api<T = any>(
  method: string,
  path: string,
  opts: { token?: string | null; body?: unknown; headers?: Record<string, string> } = {}
): Promise<ApiResponse<T>> {
  const headers: Record<string, string> = { accept: 'application/json', ...opts.headers }
  if (opts.token !== null) headers.authorization = `Bearer ${opts.token ?? TOKENS.console}`
  if (opts.body !== undefined) headers['content-type'] = 'application/json'
  const res = await fetch(baseUrl + path, {
    method,
    headers,
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  })
  const text = await res.text()
  return { status: res.status, headers: res.headers, body: text ? JSON.parse(text) : null }
}

/** Literal test tokens; .env.test holds only their SHA-256 digests. */
export const TOKENS = {
  console: 'test-console-token',
  approver: 'test-approver-token',
  readonly: 'test-readonly-token',
  otherPublisher: 'test-other-publisher-token',
} as const
