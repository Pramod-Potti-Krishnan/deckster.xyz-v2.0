"use client"

import { useEffect } from 'react'
import { reportStudioFailure } from '@/lib/error-handler'

export default function ErrorPage({
  error: _error,
}: {
  error: Error & { digest?: string }
  reset?: () => void
}) {
  useEffect(() => {
    reportStudioFailure('render_failure')
  }, [])

  return (
    <div
      role="alert"
      data-studio-recoverable-error="route"
      className="min-h-screen flex items-center justify-center p-6 bg-background text-foreground"
    >
      <div className="w-full max-w-md rounded-lg border bg-card p-6 text-center shadow-sm space-y-4">
        <p className="text-sm text-foreground">Something went wrong. Reload this page.</p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="inline-flex items-center justify-center rounded-md border px-4 py-2 text-sm font-medium hover:bg-accent"
        >
          Reload
        </button>
      </div>
    </div>
  )
}
