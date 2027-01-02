"use client"

import { useEffect } from 'react'
import DefaultGlobalError from 'next/dist/client/components/builtin/global-error'
import { reportStudioFailure } from '@/lib/studio-failure-report'

function isRecoverableErrorPageOn(): boolean {
  try {
    return process.env.NEXT_PUBLIC_STUDIO_RECOVERABLE_ERROR_PAGE_ENABLED === 'true'
  } catch {
    return false
  }
}

export default function GlobalErrorPage({
  error,
}: {
  error: Error & { digest?: string }
  reset?: () => void
}) {
  useEffect(() => {
    reportStudioFailure('render_failure')
  }, [])

  if (!isRecoverableErrorPageOn()) {
    return <DefaultGlobalError error={error} />
  }

  return (
    <html lang="en">
      <body style={{ margin: 0, fontFamily: 'system-ui, -apple-system, sans-serif' }}>
        <main
          role="alert"
          data-studio-recoverable-error="global"
          style={{
            minHeight: '100vh',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '24px',
          }}
        >
          <div
            style={{
              width: '100%',
              maxWidth: '28rem',
              border: '1px solid #e5e7eb',
              borderRadius: '8px',
              padding: '24px',
              textAlign: 'center',
            }}
          >
            <p style={{ margin: '0 0 16px 0', fontSize: '14px' }}>
              Something went wrong. Reload this page.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              style={{
                padding: '8px 16px',
                borderRadius: '6px',
                border: '1px solid #d1d5db',
                background: '#ffffff',
                cursor: 'pointer',
                fontSize: '14px',
                fontWeight: 500,
              }}
            >
              Reload
            </button>
          </div>
        </main>
      </body>
    </html>
  )
}
