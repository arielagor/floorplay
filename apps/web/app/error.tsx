'use client'

import { useEffect } from 'react'

/**
 * Route error boundary. In production Next.js replaces server error messages
 * with a digest, so the operator sees a generic message plus the reference to
 * quote, never internals.
 */
export default function RouteError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  useEffect(() => {
    console.error(error)
  }, [error])

  return (
    <section role="alert" className="error-state">
      <h1>Something went wrong loading this page</h1>
      <p>The API may be unavailable. Your rules and plans are unchanged.</p>
      {error.digest ? (
        <p className="hint">
          Reference: <code>{error.digest}</code>
        </p>
      ) : null}
      <button type="button" className="button-primary" onClick={() => retry()}>
        Try again
      </button>
    </section>
  )
}
