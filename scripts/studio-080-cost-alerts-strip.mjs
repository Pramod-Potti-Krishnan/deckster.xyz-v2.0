// Piece 080 (E17-4): Surface failures without collecting chat or slide content
// test-only comparison helper: reverses ONLY the exact Piece 080 (+ CA2-2627 §A / CA2-2626 §A) hunks back to base
// ae56e5d96a35c14581eddd453f5f924618639b6e in memory for historical base-commit / saved-baseline comparisons.
import assert from 'node:assert/strict'

export const COST_ALERTS_080_BASE_COMMIT = 'ae56e5d96a35c14581eddd453f5f924618639b6e'
const REGISTRY = 'scripts/studio-later-changes.mjs'

export const COST_ALERTS_080_MODIFIED_FILES = [
  'app/builder/page.tsx',
  'app/error.tsx',
  'app/global-error.tsx',
]

export const COST_ALERTS_080_NEW_FILES = [
  'app/api/internal/failure/route.ts',
  'lib/studio-failure-report.ts',
]

export const COST_ALERTS_080_PIN_TEST_FILES = [
  'scripts/test-studio-websocket-error-fallback.mjs',
  'scripts/test-studio-billing-l5.mjs',
  'scripts/test-studio-ux-honesty.mjs',
  'scripts/test-studio-agent-mode-wire.mjs',
]

export const COST_ALERTS_080_FILES = [
  ...COST_ALERTS_080_MODIFIED_FILES,
  ...COST_ALERTS_080_NEW_FILES,
]

export const COST_ALERTS_080_SCOPE_FILES = [
  ...COST_ALERTS_080_FILES,
  ...COST_ALERTS_080_PIN_TEST_FILES,
  'scripts/test-order-cost-alerts-080.mjs',
  'scripts/studio-080-cost-alerts-strip.mjs',
]

export const COST_ALERTS_080_SIGS = {
  'app/builder/page.tsx': [
    'isStudioFailureReportsClientOn',
    'reportStudioFailure',
    '@/lib/studio-failure-report',
  ],
  'app/error.tsx': [
    'reportStudioFailure',
    '@/lib/studio-failure-report',
  ],
  'app/global-error.tsx': [
    'reportStudioFailure',
    '@/lib/studio-failure-report',
    'next/dist/client/components/builtin/global-error',
  ],
  'scripts/test-studio-websocket-error-fallback.mjs': [
    'stripErrorPage079Later',
  ],
  'scripts/test-studio-billing-l5.mjs': [
    's.stripFirst === true',
  ],
  'scripts/test-studio-ux-honesty.mjs': [
    'WAVE3_STRIPS',
    'stripNoCheckout077Later',
  ],
  'scripts/test-studio-agent-mode-wire.mjs': [
    'stripCostAlerts080Later',
    'stripErrorPage079Later',
    'stripDraftWhileBusy078Later',
    'stripNoCheckout077Later',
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
      "import { ErrorBoundary } from '@/components/error-boundary'\nimport { isStudioRecoverableErrorPageOn } from '@/lib/error-handler'\nimport { isStudioFailureReportsClientOn, reportStudioFailure } from '@/lib/studio-failure-report'\nimport type { JobLedgerOwner, JobLedgerRow } from '@/lib/studio-job-ledger'",
      "import { ErrorBoundary } from '@/components/error-boundary'\nimport { isStudioRecoverableErrorPageOn } from '@/lib/error-handler'",
      'page.tsx:080-hunk-2',
    ],
  ],
  'app/error.tsx': [
    [
      "\"use client\"\n\nimport { useEffect } from 'react'\nimport { reportStudioFailure } from '@/lib/studio-failure-report'\n\nfunction isRecoverableErrorPageOn(): boolean {\n  try {\n    return process.env.NEXT_PUBLIC_STUDIO_RECOVERABLE_ERROR_PAGE_ENABLED === 'true'\n  } catch {\n    return false\n  }\n}\n\nfunction RecoverableErrorView() {\n  useEffect(() => {\n    reportStudioFailure('render_failure')\n  }, [])\n\n  return (\n    <div\n      role=\"alert\"\n      data-studio-recoverable-error=\"route\"\n      className=\"min-h-screen flex items-center justify-center p-6 bg-background text-foreground\"\n    >\n      <div className=\"w-full max-w-md rounded-lg border bg-card p-6 text-center shadow-sm space-y-4\">\n        <p className=\"text-sm text-foreground\">Something went wrong. Reload this page.</p>\n        <button\n          type=\"button\"\n          onClick={() => window.location.reload()}\n          className=\"inline-flex items-center justify-center rounded-md border px-4 py-2 text-sm font-medium hover:bg-accent\"\n        >\n          Reload\n        </button>\n      </div>\n    </div>\n  )\n}\n\nexport default function ErrorPage({\n  error,\n}: {\n  error: Error & { digest?: string }\n  reset?: () => void\n}) {\n  if (!isRecoverableErrorPageOn()) {\n    throw error\n  }\n\n  return <RecoverableErrorView />\n}",
      "\"use client\"\n\nexport default function ErrorPage({\n  error: _error,\n}: {\n  error: Error & { digest?: string }\n  reset?: () => void\n}) {\n  return (\n    <div\n      role=\"alert\"\n      data-studio-recoverable-error=\"route\"\n      className=\"min-h-screen flex items-center justify-center p-6 bg-background text-foreground\"\n    >\n      <div className=\"w-full max-w-md rounded-lg border bg-card p-6 text-center shadow-sm space-y-4\">\n        <p className=\"text-sm text-foreground\">Something went wrong. Reload this page.</p>\n        <button\n          type=\"button\"\n          onClick={() => window.location.reload()}\n          className=\"inline-flex items-center justify-center rounded-md border px-4 py-2 text-sm font-medium hover:bg-accent\"\n        >\n          Reload\n        </button>\n      </div>\n    </div>\n  )\n}",
      'error.tsx:080-hunk-1',
    ],
  ],
  'app/global-error.tsx': [
    [
      "\"use client\"\n\nimport { useEffect } from 'react'\nimport DefaultGlobalError from 'next/dist/client/components/builtin/global-error'\nimport { reportStudioFailure } from '@/lib/studio-failure-report'\n\nfunction isRecoverableErrorPageOn(): boolean {\n  try {\n    return process.env.NEXT_PUBLIC_STUDIO_RECOVERABLE_ERROR_PAGE_ENABLED === 'true'\n  } catch {\n    return false\n  }\n}\n\nexport default function GlobalErrorPage({\n  error,\n}: {\n  error: Error & { digest?: string }\n  reset?: () => void\n}) {\n  useEffect(() => {\n    reportStudioFailure('render_failure')\n  }, [])\n\n  if (!isRecoverableErrorPageOn()) {\n    return <DefaultGlobalError error={error} />\n  }\n\n  return (",
      "\"use client\"\n\nexport default function GlobalErrorPage({\n  error: _error,\n}: {\n  error: Error & { digest?: string }\n  reset?: () => void\n}) {\n  return (",
      'global-error.tsx:080-hunk-1',
    ],
  ],
  'scripts/test-studio-websocket-error-fallback.mjs': [
    [
      "import postcss from 'postcss'\nimport { stripErrorPage079Later } from './studio-079-error-page-strip.mjs' // LATER-CHANGES: registry read (PIECE-079)",
      "import postcss from 'postcss'",
      'test-studio-websocket-error-fallback.mjs:080-hunk-1',
    ],
    [
      "assert.equal(stripErrorPage079Later(file,source).replace(\"import { WebSocketErrorFallback } from './websocket-error-fallback'\\n\",'').replace('<WebSocketErrorFallback errorDetails={errorDetails} retry={retry} />',before.trimStart()),original,'Whole original boundary class/lifecycle/recovery/error manager/logging/generic fallback is byte-exact')",
      "assert.equal(source.replace(\"import { WebSocketErrorFallback } from './websocket-error-fallback'\\n\",'').replace('<WebSocketErrorFallback errorDetails={errorDetails} retry={retry} />',before.trimStart()),original,'Whole original boundary class/lifecycle/recovery/error manager/logging/generic fallback is byte-exact')",
      'test-studio-websocket-error-fallback.mjs:080-hunk-2',
    ],
  ],
  'scripts/test-studio-billing-l5.mjs': [
    [
      "const applyAll = (list, rel, text) => { const pre = list.filter(s => typeof s === 'function' && s.stripFirst === true); const ordered = [...pre, ...list.filter(s => !pre.includes(s))]; return ordered.reduce((out, strip) => { const next = typeof strip === 'function' ? strip(rel, out) : out; return typeof next === 'string' ? next : out }, text) }",
      "const applyAll = (list, rel, text) => list.reduce((out, strip) => { const next = typeof strip === 'function' ? strip(rel, out) : out; return typeof next === 'string' ? next : out }, text)",
      'test-studio-billing-l5.mjs:080-hunk-1',
    ],
  ],
  'scripts/test-studio-ux-honesty.mjs': [
    [
      "import { stripUxHonesty as stripOwnUxHonesty } from './studio-ux-honesty-strip.mjs' // LATER-CHANGES: registry read (CHAIN-TEST-FIX)\nimport { stripCostAlerts080Later } from './studio-080-cost-alerts-strip.mjs' // LATER-CHANGES: registry read (PIECE-080)\nimport { stripErrorPage079Later } from './studio-079-error-page-strip.mjs' // LATER-CHANGES: registry read (PIECE-079)\nimport { stripDraftWhileBusy078Later } from './studio-078-draft-while-busy-strip.mjs' // LATER-CHANGES: registry read (PIECE-078)\nimport { stripNoCheckout077Later } from './studio-077-no-checkout-strip.mjs' // LATER-CHANGES: registry read (PIECE-077)\n\nconst WAVE3_STRIPS = [stripCostAlerts080Later, stripErrorPage079Later, stripDraftWhileBusy078Later, stripNoCheckout077Later]\nconst root = path.resolve(new URL('..', import.meta.url).pathname)\nconst read = rel => WAVE3_STRIPS.reduce((t, f) => f(rel, t), fs.readFileSync(path.join(root, rel), 'utf8'))",
      "import { stripUxHonesty as stripOwnUxHonesty } from './studio-ux-honesty-strip.mjs' // LATER-CHANGES: registry read (CHAIN-TEST-FIX)\n\nconst root = path.resolve(new URL('..', import.meta.url).pathname)\nconst read = rel => fs.readFileSync(path.join(root, rel), 'utf8')",
      'test-studio-ux-honesty.mjs:080-hunk-1',
    ],
    [
      "  text = LATER_STRIPS.slice(LATER_STRIPS.indexOf(stripOwnUxHonesty) + 1).filter(f => !WAVE3_STRIPS.includes(f)).reduce((t, f) => f('app/(app)/billing/page.tsx', t), text) // LATER-CHANGES: registry read (CHAIN-TEST-FIX): the lines changes registered AFTER this one put on Billing (F4/F6 widened the pricing import) are put back first",
      "  text = LATER_STRIPS.slice(LATER_STRIPS.indexOf(stripOwnUxHonesty) + 1).reduce((t, f) => f('app/(app)/billing/page.tsx', t), text) // LATER-CHANGES: registry read (CHAIN-TEST-FIX): the lines changes registered AFTER this one put on Billing (F4/F6 widened the pricing import) are put back first",
      'test-studio-ux-honesty.mjs:080-hunk-2',
    ],
  ],
  'scripts/test-studio-agent-mode-wire.mjs': [
    [
      "import { stripNoCheckout077Later, NO_CHECKOUT_077_FILES } from './studio-077-no-checkout-strip.mjs' // LATER-CHANGES: registry read (PIECE-077)\nimport { stripDraftWhileBusy078Later, DRAFT_WHILE_BUSY_078_FILES } from './studio-078-draft-while-busy-strip.mjs' // LATER-CHANGES: registry read (PIECE-078)\nimport { stripErrorPage079Later, ERROR_PAGE_079_MODIFIED_FILES } from './studio-079-error-page-strip.mjs' // LATER-CHANGES: registry read (PIECE-079)\nimport { stripCostAlerts080Later, COST_ALERTS_080_MODIFIED_FILES } from './studio-080-cost-alerts-strip.mjs' // LATER-CHANGES: registry read (PIECE-080)\n",
      '',
      'test-studio-agent-mode-wire.mjs:080-hunk-1',
    ],
    [
      "{ const realRead = fs.readFileSync; fs.readFileSync = function (file, ...rest) { const out = realRead.call(this, file, ...rest); const rel = typeof file === 'string' ? path.relative(root, file) : ''; return typeof out === 'string' && COST_ALERTS_080_MODIFIED_FILES.includes(rel) ? stripCostAlerts080Later(rel, out) : out } } // LATER-CHANGES: registry read (PIECE-080)\n{ const realRead = fs.readFileSync; fs.readFileSync = function (file, ...rest) { const out = realRead.call(this, file, ...rest); const rel = typeof file === 'string' ? path.relative(root, file) : ''; return typeof out === 'string' && ERROR_PAGE_079_MODIFIED_FILES.includes(rel) ? stripErrorPage079Later(rel, out) : out } } // LATER-CHANGES: registry read (PIECE-079)\n{ const realRead = fs.readFileSync; fs.readFileSync = function (file, ...rest) { const out = realRead.call(this, file, ...rest); const rel = typeof file === 'string' ? path.relative(root, file) : ''; return typeof out === 'string' && DRAFT_WHILE_BUSY_078_FILES.includes(rel) ? stripDraftWhileBusy078Later(rel, out) : out } } // LATER-CHANGES: registry read (PIECE-078)\n{ const realRead = fs.readFileSync; fs.readFileSync = function (file, ...rest) { const out = realRead.call(this, file, ...rest); const rel = typeof file === 'string' ? path.relative(root, file) : ''; return typeof out === 'string' && NO_CHECKOUT_077_FILES.includes(rel) ? stripNoCheckout077Later(rel, out) : out } } // LATER-CHANGES: registry read (PIECE-077)\n",
      '',
      'test-studio-agent-mode-wire.mjs:080-hunk-2',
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
    return text.replace(/^.*import\('\.\/studio-080-cost-alerts-strip\.mjs'\).*\/\/ LATER-CHANGE:.*\n/gm, '')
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
    return text.replace(/^.*import\('\.\/studio-080-cost-alerts-strip\.mjs'\).*\/\/ LATER-CHANGE:.*\n/gm, '')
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
