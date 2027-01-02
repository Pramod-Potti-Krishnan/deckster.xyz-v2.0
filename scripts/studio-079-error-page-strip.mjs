// Piece 079 (E17-6): Keep signed-in users on a recoverable error page
// test-only comparison helper: reverses ONLY the exact Piece 079 hunks back to base
// b87eda9f4aa930124d663e5c49fbc7b09ed8e384 in memory for historical base-commit / saved-baseline comparisons.
import assert from 'node:assert/strict'

export const ERROR_PAGE_079_BASE_COMMIT = '6e7ea5f0cef0757321c997b83524d4bcb9850d7d'
const REGISTRY = 'scripts/studio-later-changes.mjs'

export const ERROR_PAGE_079_MODIFIED_FILES = [
  'app/builder/page.tsx',
  'components/error-boundary.tsx',
  'lib/error-handler.ts',
]

export const ERROR_PAGE_079_NEW_FILES = [
  'app/error.tsx',
  'app/global-error.tsx',
]

export const ERROR_PAGE_079_FILES = [
  ...ERROR_PAGE_079_MODIFIED_FILES,
  ...ERROR_PAGE_079_NEW_FILES,
]

export const ERROR_PAGE_079_SCOPE_FILES = [
  ...ERROR_PAGE_079_FILES,
  'scripts/test-order-error-page-079.mjs',
  'scripts/test-studio-websocket-error-fallback.mjs',
  'scripts/studio-079-error-page-strip.mjs',
]

export const ERROR_PAGE_079_SIGS = {
  'app/builder/page.tsx': [
    'isStudioRecoverableErrorPageOn',
  ],
  'components/error-boundary.tsx': [
    'isStudioRecoverableErrorPageOn',
    'data-studio-recoverable-error="boundary"',
  ],
  'lib/error-handler.ts': [
    'STUDIO_RECOVERABLE_ERROR_PAGE_FLAG',
    'isStudioRecoverableErrorPageOn',
  ],
}

export const ERROR_PAGE_079_PAIRS = {
  'app/builder/page.tsx': [
    [
      "export default function BuilderPage() {\n  const content = (\n    <Suspense fallback={<BuilderLoadingState />}>\n      <BuilderAuthBoundary />\n    </Suspense>\n  )\n  if (isStudioRecoverableErrorPageOn()) {\n    return <ErrorBoundary>{content}</ErrorBoundary>\n  }\n  return (\n    <WebSocketErrorBoundary>\n      {content}\n    </WebSocketErrorBoundary>\n  )\n}",
      "export default function BuilderPage() {\n  return (\n    <WebSocketErrorBoundary>\n      <Suspense fallback={<BuilderLoadingState />}>\n        <BuilderAuthBoundary />\n      </Suspense>\n    </WebSocketErrorBoundary>\n  )\n}",
      'page.tsx:079-hunk-1',
    ],
    [
      "import { RESEARCH_BY_LEVEL_FRESH, STUDIO_RESEARCH_DEFAULT_BY_LEVEL, researchByLevel, type ResearchByLevelState } from '@/lib/studio-research-by-level' // RESEARCH-BY-LEVEL\nimport { ErrorBoundary } from '@/components/error-boundary'\nimport { isStudioRecoverableErrorPageOn } from '@/lib/error-handler'",
      "import { RESEARCH_BY_LEVEL_FRESH, STUDIO_RESEARCH_DEFAULT_BY_LEVEL, researchByLevel, type ResearchByLevelState } from '@/lib/studio-research-by-level' // RESEARCH-BY-LEVEL",
      'page.tsx:079-hunk-2',
    ],
  ],
  'components/error-boundary.tsx': [
    [
      "import {\n  errorHandler,\n  ErrorDetails,\n  ErrorCategory,\n  isStudioRecoverableErrorPageOn,\n  RECOVERABLE_ERROR_PAGE_MESSAGE,\n  RECOVERABLE_ERROR_PAGE_BUTTON,\n} from '@/lib/error-handler'",
      "import { errorHandler, ErrorDetails, ErrorCategory } from '@/lib/error-handler'",
      'error-boundary.tsx:079-hunk-1',
    ],
    [
      "function DefaultErrorFallback({ error, errorDetails, retry }: ErrorFallbackProps) {\n  if (isStudioRecoverableErrorPageOn()) {\n    return (\n      <div\n        role=\"alert\"\n        data-studio-recoverable-error=\"boundary\"\n        className=\"flex items-center justify-center min-h-[400px] p-4\"\n      >\n        <Card className=\"w-full max-w-md\">\n          <CardContent className=\"pt-6 space-y-4 text-center\">\n            <p className=\"text-sm text-gray-700\">{RECOVERABLE_ERROR_PAGE_MESSAGE}</p>\n            <div className=\"flex justify-center\">\n              <Button\n                type=\"button\"\n                onClick={() => window.location.reload()}\n                variant=\"outline\"\n                className=\"w-full\"\n              >\n                <RefreshCw className=\"mr-2 h-4 w-4\" />\n                {RECOVERABLE_ERROR_PAGE_BUTTON}\n              </Button>\n            </div>\n          </CardContent>\n        </Card>\n      </div>\n    )\n  }\n\n  const getErrorIcon = () => {",
      "function DefaultErrorFallback({ error, errorDetails, retry }: ErrorFallbackProps) {\n  const getErrorIcon = () => {",
      'error-boundary.tsx:079-hunk-2',
    ],
  ],
  'lib/error-handler.ts': [
    [
      "import { useState, useEffect, useCallback } from 'react';\n\nexport const STUDIO_RECOVERABLE_ERROR_PAGE_FLAG = 'NEXT_PUBLIC_STUDIO_RECOVERABLE_ERROR_PAGE_ENABLED' as const;\nexport const RECOVERABLE_ERROR_PAGE_MESSAGE = 'Something went wrong. Reload this page.' as const;\nexport const RECOVERABLE_ERROR_PAGE_BUTTON = 'Reload' as const;\n\nexport function isStudioRecoverableErrorPageOn(): boolean {\n  try {\n    return process.env.NEXT_PUBLIC_STUDIO_RECOVERABLE_ERROR_PAGE_ENABLED === 'true';\n  } catch {\n    return false;\n  }\n}",
      "import { useState, useEffect, useCallback } from 'react';",
      'error-handler.ts:079-hunk-1',
    ],
    [
      "  // Specific error handlers\n  private handleAuthError(error: ErrorDetails): void {\n    if (isStudioRecoverableErrorPageOn()) {\n      return;\n    }\n    // Clear stored tokens",
      "  // Specific error handlers\n  private handleAuthError(error: ErrorDetails): void {\n    // Clear stored tokens",
      'error-handler.ts:079-hunk-2',
    ],
  ],
}

function countOccurrences(haystack, needle) {
  let n = 0
  let at = 0
  while ((at = haystack.indexOf(needle, at)) !== -1) {
    n += 1
    at += needle.length
  }
  return n
}

export function stripErrorPage079(rel, text) {
  if (rel === REGISTRY) {
    return text.replace(/^.*import\('\.\/studio-079-error-page-strip\.mjs'\).*\/\/ LATER-CHANGE:.*\n/gm, '')
  }
  const pairs = ERROR_PAGE_079_PAIRS[rel]
  if (!pairs) return text
  let out = text
  for (const [after, before, label] of pairs) {
    const n = countOccurrences(out, after)
    assert.equal(n, 1, `stripErrorPage079 (${rel} :: ${label}): expected exact 1 match, found ${n}`)
    out = out.replace(after, before)
  }
  return out
}

export function stripErrorPage079Later(rel, text) {
  if (rel === REGISTRY) {
    return text.replace(/^.*import\('\.\/studio-079-error-page-strip\.mjs'\).*\/\/ LATER-CHANGE:.*\n/gm, '')
  }
  const pairs = ERROR_PAGE_079_PAIRS[rel]
  if (!pairs) return text
  let out = text
  let matched = 0
  for (const [after, before, label] of pairs) {
    const n = countOccurrences(out, after)
    assert.ok(n <= 1, `stripErrorPage079Later (${rel} :: ${label}): expected <=1 match, found ${n}`)
    if (n === 1) {
      out = out.replace(after, before)
      matched += 1
    }
  }
  if (matched === 0) {
    for (const sig of ERROR_PAGE_079_SIGS[rel] ?? []) {
      assert.equal(
        out.includes(sig),
        false,
        `stripErrorPage079Later (${rel}): drifted (signature ${JSON.stringify(sig)} present but exact hunks missing)`,
      )
    }
    return text
  }
  assert.equal(
    matched,
    pairs.length,
    `stripErrorPage079Later (${rel}): partial match (${matched}/${pairs.length} hunks) — refusing to skip`,
  )
  return out
}
stripErrorPage079Later.stripFirst = true
