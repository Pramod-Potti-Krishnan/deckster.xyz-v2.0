// Piece 080 (E17-4): Surface failures without collecting chat or slide content
// test-only comparison helper: reverses ONLY the exact Piece 080 hunks back to base
// 060f3389045f8f639e0568130fd40148c7f7749c in memory for historical base-commit / saved-baseline comparisons.
import assert from 'node:assert/strict'

export const COST_ALERTS_080_BASE_COMMIT = '060f3389045f8f639e0568130fd40148c7f7749c'
const REGISTRY = 'scripts/studio-later-changes.mjs'

export const COST_ALERTS_080_MODIFIED_FILES = [
  'app/builder/page.tsx',
  'app/error.tsx',
  'app/global-error.tsx',
  'lib/error-handler.ts',
]

export const COST_ALERTS_080_NEW_FILES = [
  'app/api/internal/failure/route.ts',
]

export const COST_ALERTS_080_FILES = [
  ...COST_ALERTS_080_MODIFIED_FILES,
  ...COST_ALERTS_080_NEW_FILES,
]

export const COST_ALERTS_080_SCOPE_FILES = [
  ...COST_ALERTS_080_FILES,
  'scripts/test-order-cost-alerts-080.mjs',
  'scripts/studio-080-cost-alerts-strip.mjs',
]

export const COST_ALERTS_080_SIGS = {
  'app/builder/page.tsx': [
    'isStudioFailureReportsClientOn',
    'reportStudioFailure',
  ],
  'app/error.tsx': [
    'reportStudioFailure',
  ],
  'app/global-error.tsx': [
    'reportStudioFailure',
  ],
  'lib/error-handler.ts': [
    'STUDIO_FAILURE_REPORTS_CLIENT_FLAG',
    'reportStudioFailure',
  ],
}

export const COST_ALERTS_080_PAIRS = {
  'app/builder/page.tsx': [
    [
      "    // NEXT_PUBLIC_STUDIO_JOB_LEDGER: Director's job rows (job_update, sync_response jobs) go to this tab's ledger. Off: not passed.\n    ...(STUDIO_JOB_LEDGER_ENABLED ? { onJobUpdate: studioJobLedger.onJobUpdate, onJobsSync: studioJobLedger.onJobsSync } : {}),\n    ...(STUDIO_JOB_LEDGER_ENABLED && isStudioFailureReportsClientOn() ? {\n      onJobUpdate: (row: JobLedgerRow, owner: JobLedgerOwner) => {\n        studioJobLedger.onJobUpdate(row, owner)\n        if (owner.isCurrent() && row.state === 'timed_out') {\n          reportStudioFailure('job_timeout')\n        }\n      },\n    } : {}),",
      "    // NEXT_PUBLIC_STUDIO_JOB_LEDGER: Director's job rows (job_update, sync_response jobs) go to this tab's ledger. Off: not passed.\n    ...(STUDIO_JOB_LEDGER_ENABLED ? { onJobUpdate: studioJobLedger.onJobUpdate, onJobsSync: studioJobLedger.onJobsSync } : {}),",
      'page.tsx:080-hunk-1',
    ],
    [
      "import { ErrorBoundary } from '@/components/error-boundary'\nimport { isStudioRecoverableErrorPageOn } from '@/lib/error-handler'\nimport { isStudioFailureReportsClientOn, reportStudioFailure } from '@/lib/error-handler'\nimport type { JobLedgerOwner, JobLedgerRow } from '@/lib/studio-job-ledger'",
      "import { ErrorBoundary } from '@/components/error-boundary'\nimport { isStudioRecoverableErrorPageOn } from '@/lib/error-handler'",
      'page.tsx:080-hunk-2',
    ],
  ],
  'app/error.tsx': [
    [
      "\"use client\"\n\nimport { useEffect } from 'react'\nimport { reportStudioFailure } from '@/lib/error-handler'\n\nexport default function ErrorPage({\n  error: _error,\n}: {\n  error: Error & { digest?: string }\n  reset?: () => void\n}) {\n  useEffect(() => {\n    reportStudioFailure('render_failure')\n  }, [])\n\n  return (",
      "\"use client\"\n\nexport default function ErrorPage({\n  error: _error,\n}: {\n  error: Error & { digest?: string }\n  reset?: () => void\n}) {\n  return (",
      'error.tsx:080-hunk-1',
    ],
  ],
  'app/global-error.tsx': [
    [
      "\"use client\"\n\nimport { useEffect } from 'react'\nimport { reportStudioFailure } from '@/lib/error-handler'\n\nexport default function GlobalErrorPage({\n  error: _error,\n}: {\n  error: Error & { digest?: string }\n  reset?: () => void\n}) {\n  useEffect(() => {\n    reportStudioFailure('render_failure')\n  }, [])\n\n  return (",
      "\"use client\"\n\nexport default function GlobalErrorPage({\n  error: _error,\n}: {\n  error: Error & { digest?: string }\n  reset?: () => void\n}) {\n  return (",
      'global-error.tsx:080-hunk-1',
    ],
  ],
  'lib/error-handler.ts': [
    [
      "export function isStudioRecoverableErrorPageOn(): boolean {\n  try {\n    return process.env.NEXT_PUBLIC_STUDIO_RECOVERABLE_ERROR_PAGE_ENABLED === 'true';\n  } catch {\n    return false;\n  }\n}\n\nexport const STUDIO_FAILURE_REPORTS_CLIENT_FLAG = 'NEXT_PUBLIC_STUDIO_FAILURE_REPORTS_ENABLED' as const;\nexport const STUDIO_FAILURE_REPORT_CODES = ['render_failure', 'job_timeout'] as const;\nexport type StudioFailureReportCode = (typeof STUDIO_FAILURE_REPORT_CODES)[number];\n\nexport function isStudioFailureReportsClientOn(): boolean {\n  try {\n    return process.env.NEXT_PUBLIC_STUDIO_FAILURE_REPORTS_ENABLED === 'true';\n  } catch {\n    return false;\n  }\n}\n\nexport function isStudioFailureReportCode(value: unknown): value is StudioFailureReportCode {\n  return value === 'render_failure' || value === 'job_timeout';\n}\n\n/**\n * Send a fixed, privacy-preserving failure code to Studio's same-origin internal failure route.\n * Off by default (NEXT_PUBLIC_STUDIO_FAILURE_REPORTS_ENABLED === \"true\").\n * Never includes identities, URLs, exception text, stacks, or session payloads.\n */\nexport function reportStudioFailure(code: StudioFailureReportCode): void {\n  if (!isStudioFailureReportsClientOn()) return;\n  if (!isStudioFailureReportCode(code)) return;\n  if (typeof fetch !== 'function') return;\n  try {\n    void fetch('/api/internal/failure', {\n      method: 'POST',\n      headers: { 'Content-Type': 'application/json' },\n      body: JSON.stringify({ code }),\n      keepalive: true,\n    }).catch(() => {});\n  } catch {\n    // Failure reporting must never interfere with recovery or raise unhandled errors.\n  }\n}",
      "export function isStudioRecoverableErrorPageOn(): boolean {\n  try {\n    return process.env.NEXT_PUBLIC_STUDIO_RECOVERABLE_ERROR_PAGE_ENABLED === 'true';\n  } catch {\n    return false;\n  }\n}",
      'error-handler.ts:080-hunk-1',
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

export function stripCostAlerts080(rel, text) {
  if (rel === REGISTRY) {
    return text.replace(/^\s*\(await import\('\.\/studio-080-cost-alerts-strip\.mjs'\)\)\.stripCostAlerts080Later,[^\n]*\n/m, '')
  }
  const pairs = COST_ALERTS_080_PAIRS[rel]
  if (!pairs) return text
  let out = text
  for (const [after, before, label] of pairs) {
    const n = countOccurrences(out, after)
    assert.equal(n, 1, `stripCostAlerts080 (${rel} :: ${label}): expected exact 1 match, found ${n}`)
    out = out.replace(after, before)
  }
  return out
}

export function stripCostAlerts080Later(rel, text) {
  if (rel === REGISTRY) {
    return text.replace(/^\s*\(await import\('\.\/studio-080-cost-alerts-strip\.mjs'\)\)\.stripCostAlerts080Later,[^\n]*\n/m, '')
  }
  const pairs = COST_ALERTS_080_PAIRS[rel]
  if (!pairs) return text
  let out = text
  let matched = 0
  for (const [after, before, label] of pairs) {
    const n = countOccurrences(out, after)
    assert.ok(n <= 1, `stripCostAlerts080Later (${rel} :: ${label}): expected <=1 match, found ${n}`)
    if (n === 1) {
      out = out.replace(after, before)
      matched += 1
    }
  }
  if (matched === 0) {
    for (const sig of COST_ALERTS_080_SIGS[rel] ?? []) {
      assert.equal(
        out.includes(sig),
        false,
        `stripCostAlerts080Later (${rel}): drifted (signature ${JSON.stringify(sig)} present but exact hunks missing)`,
      )
    }
    return text
  }
  assert.equal(
    matched,
    pairs.length,
    `stripCostAlerts080Later (${rel}): partial match (${matched}/${pairs.length} hunks) — refusing to skip`,
  )
  return out
}
stripCostAlerts080Later.stripFirst = true
