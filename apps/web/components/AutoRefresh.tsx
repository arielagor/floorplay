'use client'

import { useRouter } from 'next/navigation'
import { useEffect } from 'react'

/** Re-renders the server page every few seconds while a job is still running. */
export function AutoRefresh({ active, everyMs = 2000 }: { active: boolean; everyMs?: number }) {
  const router = useRouter()
  useEffect(() => {
    if (!active) return
    const t = setInterval(() => router.refresh(), everyMs)
    return () => clearInterval(t)
  }, [active, everyMs, router])
  return active ? (
    <p role="status" className="hint">
      Applying in the background. This page updates on its own.
    </p>
  ) : null
}
