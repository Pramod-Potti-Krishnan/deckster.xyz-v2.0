// Two Pop-ups (CA2-2595 §E — NEXT_PUBLIC_STUDIO_SAFE_SLIDE_ERROR_TOAST_ENABLED)
// test-only comparison helper: reverses ONLY the exact Two Pop-ups hunks back to base
// 95626feba56a5980d5f42712fac6dc0c63d5e3b2 in memory for historical base-commit / saved-baseline comparisons.
import assert from 'node:assert/strict'

export const SAFE_SLIDE_ERROR_TOAST_BASE_COMMIT = "95626feba56a5980d5f42712fac6dc0c63d5e3b2"
const REGISTRY = 'scripts/studio-later-changes.mjs'

export const SAFE_SLIDE_ERROR_TOAST_FILES = [
  "app/builder/page.tsx"
]

export const SAFE_SLIDE_ERROR_TOAST_SCOPE_FILES = new Set([
  ...SAFE_SLIDE_ERROR_TOAST_FILES,
  'lib/studio-safe-slide-error-toast.ts',
  'scripts/studio-popups-safe-slide-error-toast-strip.mjs',
  'scripts/test-order-safe-slide-error-toast.mjs',
  'scripts/studio-join3-strip.mjs',
  'scripts/test-order-template-guard-090-studio.mjs',
  'scripts/test-order-safe-slide-menu-063-studio.mjs',
  'scripts/test-order-safe-refine-062-studio.mjs',
  'scripts/test-order-build-guard-054.mjs',
  REGISTRY,
])

export const SAFE_SLIDE_ERROR_TOAST_SIGS = {
  "app/builder/page.tsx": [
    "studio-safe-slide-error-toast",
    "resolveSlideComposeErrorToast"
  ]
}

export const SAFE_SLIDE_ERROR_TOAST_PAIRS = {
  "app/builder/page.tsx": [
    [
      "} from '@/lib/studio-compose-job-failsafe'\nimport { resolveSlideComposeErrorToast } from '@/lib/studio-safe-slide-error-toast'\nimport { STUDIO_COMPOSER_DRAFT_ENABLED } from '@/lib/studio-composer-draft'",
      "} from '@/lib/studio-compose-job-failsafe'\nimport { STUDIO_COMPOSER_DRAFT_ENABLED } from '@/lib/studio-composer-draft'",
      "page.tsx:popups-hunk-1"
    ],
    [
      "                  toast({\n                    ...resolveSlideComposeErrorToast({\n                      kind: 'refine',\n                      rawError: errors[0],\n                      source: 'recovery',\n                      jobId,\n                    }),\n                    variant: 'destructive',",
      "                  toast({\n                    title: 'Refine failed',\n                    description: errors[0],\n                    variant: 'destructive',",
      "page.tsx:popups-hunk-2"
    ],
    [
      "                toast({\n                  ...resolveSlideComposeErrorToast({\n                    kind: 'slide',\n                    rawError: errors[0],\n                    source: 'recovery',\n                    jobId,\n                  }),\n                  variant: 'destructive',",
      "                toast({\n                  title: 'Slide failed',\n                  description: errors[0],\n                  variant: 'destructive',",
      "page.tsx:popups-hunk-3"
    ],
    [
      "        toast({\n          ...resolveSlideComposeErrorToast({\n            kind: 'refine',\n            rawError: errors[0],\n            stage: payload.stage,\n            source: 'ws',\n            jobId: payload.job_id,\n          }),\n          variant: 'destructive',",
      "        toast({\n          title: 'Refine failed',\n          description: errors[0] ?? (payload.stage ? `Failed during ${payload.stage}.` : 'Slide refinement failed.'),\n          variant: 'destructive',",
      "page.tsx:popups-hunk-4"
    ],
    [
      "      toast({\n        ...resolveSlideComposeErrorToast({\n          kind: 'slide',\n          rawError: errors[0],\n          stage: payload.stage,\n          source: 'ws',\n          jobId: payload.job_id,\n        }),\n        variant: 'destructive',",
      "      toast({\n        title: 'Slide failed',\n        description: errors[0] ?? (payload.stage ? `Failed during ${payload.stage}.` : 'Slide Composer failed.'),\n        variant: 'destructive',",
      "page.tsx:popups-hunk-5"
    ]
  ]
}

function countOccurrences(haystack, needle) {
  let count = 0
  let pos = 0
  while (true) {
    const idx = haystack.indexOf(needle, pos)
    if (idx === -1) return count
    count += 1
    pos = idx + needle.length
  }
}

function replaceExactOnce(text, target, replacement, label) {
  const first = text.indexOf(target)
  assert.notEqual(first, -1, `stripSafeSlideErrorToast: expected hunk not found (${label})`)
  const second = text.indexOf(target, first + 1)
  assert.equal(second, -1, `stripSafeSlideErrorToast: expected hunk matched more than once (${label})`)
  return text.slice(0, first) + replacement + text.slice(first + target.length)
}

export function stripSafeSlideErrorToast(rel, text) {
  if (typeof text !== 'string') return text
  const pairs = SAFE_SLIDE_ERROR_TOAST_PAIRS[rel]
  if (!pairs) return text
  let out = text
  for (const [after, before, label] of pairs) {
    out = replaceExactOnce(out, after, before, `${rel} :: ${label}`)
  }
  return out
}

export function stripSafeSlideErrorToastLater(rel, text) {
  if (typeof text !== 'string') return text
  if (rel === REGISTRY) {
    return text.replace(/^.*import\('\.\/studio-popups-safe-slide-error-toast-strip\.mjs'\).*\/\/ LATER-CHANGE:.*\n/gm, '')
  }
  const pairs = SAFE_SLIDE_ERROR_TOAST_PAIRS[rel]
  if (!pairs) return text
  let matched = 0
  for (const [after, , label] of pairs) {
    const n = countOccurrences(text, after)
    assert.ok(n <= 1, `stripSafeSlideErrorToastLater (${rel} :: ${label}): expected <=1 match, found ${n}`)
    if (n === 1) matched += 1
  }
  if (matched === pairs.length) {
    return stripSafeSlideErrorToast(rel, text)
  }
  if (matched === 0) {
    for (const sig of SAFE_SLIDE_ERROR_TOAST_SIGS[rel] ?? []) {
      assert.equal(
        text.includes(sig),
        false,
        `stripSafeSlideErrorToastLater (${rel}): drifted (signature ${JSON.stringify(sig)} present but exact hunks missing)`,
      )
    }
    return text
  }
  assert.equal(
    matched,
    pairs.length,
    `stripSafeSlideErrorToastLater (${rel}): partial match (${matched}/${pairs.length} hunks) — refusing to skip`,
  )
  return text
}

stripSafeSlideErrorToastLater.stripFirst = true
