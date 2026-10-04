import env from '#start/env'
import type { AdServerAdapter } from './adapter.js'
import { MockAdServerAdapter } from './mock_adapter.js'

let current: AdServerAdapter | null = null

/** The configured adapter. Only the mock exists; a real one would be chosen per publisher here. */
export function adServer(): AdServerAdapter {
  current ??= new MockAdServerAdapter({ rate: env.get('MOCK_AD_SERVER_FAULT_RATE') ?? 0 })
  return current
}

/** Test seam: swap in an adapter with scripted faults. */
export function setAdServer(adapter: AdServerAdapter | null) {
  current = adapter
}
