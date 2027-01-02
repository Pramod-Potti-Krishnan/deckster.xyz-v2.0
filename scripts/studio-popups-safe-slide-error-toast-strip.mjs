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
      "} from '@/lib/studio-compose-job-failsafe'\nimport {\n  intakeSlideComposeFailure,\n  normalizeRestoredSlideComposeErrors,\n  resolveSlideComposeErrorToast,\n  sanitizeSlideComposeFailsafeMessage,\n  sanitizeSlideComposeJobsRecord,\n  sanitizeSlideComposeRetryFailure,\n} from '@/lib/studio-safe-slide-error-toast'\nimport { STUDIO_COMPOSER_DRAFT_ENABLED } from '@/lib/studio-composer-draft'",
      "} from '@/lib/studio-compose-job-failsafe'\nimport { STUDIO_COMPOSER_DRAFT_ENABLED } from '@/lib/studio-composer-draft'",
      "page.tsx:popups-hunk-1"
    ],
    [
      "  errors?: string[]\n  submitRefusal?: boolean\n}",
      "  errors?: string[]\n}",
      "page.tsx:popups-hunk-2"
    ],
    [
      "                clearSlideComposeWatchdog(jobId)\n                const recoveredKind: SlideComposeJobKind = recovered.kind\n                const isCancelled = recovered.status === 'cancelled'\n                const hasLiveCard = recoveredKind !== 'refine' && Boolean(slideComposeJobsRef.current[jobId]) && !isCancelled\n                const intake = intakeSlideComposeFailure({\n                  kind: recoveredKind,\n                  rawErrors: recovered.errors,\n                  source: 'recovery',\n                  jobId,\n                  cancelled: isCancelled,\n                  hasLiveCard,\n                })\n                const errors = intake.displayErrors\n                if (recoveredKind === 'refine') {\n                  if (process.env.NEXT_PUBLIC_STUDIO_SLIDE_REGENERATE_ENABLED === 'true') rememberAddSlideV2Failed(addSlideV2Generated, jobId, intake.addSlideMessage)\n                  void composeViewerApiRef.current?.refineOverlayClear(jobId).catch(error => {",
      "                clearSlideComposeWatchdog(jobId)\n                const errors = recovered.errors.length > 0\n                  ? recovered.errors\n                  : [`Slide Composer ${recovered.status}.`]\n                const recoveredKind: SlideComposeJobKind = recovered.kind\n                if (recoveredKind === 'refine') {\n                  if (process.env.NEXT_PUBLIC_STUDIO_SLIDE_REGENERATE_ENABLED === 'true') rememberAddSlideV2Failed(addSlideV2Generated, jobId, errors[0])\n                  void composeViewerApiRef.current?.refineOverlayClear(jobId).catch(error => {",
      "page.tsx:popups-hunk-3"
    ],
    [
      "                  toast({\n                    ...resolveSlideComposeErrorToast({\n                      kind: 'refine',\n                      rawError: intake.toast.description,\n                      source: 'recovery',\n                      jobId,\n                      cancelled: isCancelled,\n                      alreadyLogged: true,\n                    }),\n                    variant: 'destructive',",
      "                  toast({\n                    title: 'Refine failed',\n                    description: errors[0],\n                    variant: 'destructive',",
      "page.tsx:popups-hunk-4"
    ],
    [
      "                toast({\n                  ...resolveSlideComposeErrorToast({\n                    kind: 'slide',\n                    rawError: intake.toast.description,\n                    source: 'recovery',\n                    jobId,\n                    cancelled: isCancelled,\n                    hasRetry: hasLiveCard,\n                    alreadyLogged: true,\n                  }),\n                  variant: 'destructive',",
      "                toast({\n                  title: 'Slide failed',\n                  description: errors[0],\n                  variant: 'destructive',",
      "page.tsx:popups-hunk-5"
    ],
    [
      "      const failedKind: SlideComposeJobKind = payload.kind ?? failedJob?.kind ?? 'compose'\n      const isCancelled = (payload as { status?: unknown }).status === 'cancelled'\n      const hasLiveCard = failedKind !== 'refine' && Boolean(failedJob) && !isCancelled\n      const intake = intakeSlideComposeFailure({\n        kind: failedKind,\n        rawErrors: errors,\n        stage: payload.stage,\n        source: 'ws',\n        jobId: payload.job_id,\n        cancelled: isCancelled,\n        hasLiveCard,\n      })\n      setSlideComposePanelEvent({",
      "      const failedKind: SlideComposeJobKind = payload.kind ?? failedJob?.kind ?? 'compose'\n      setSlideComposePanelEvent({",
      "page.tsx:popups-hunk-6"
    ],
    [
      "        status: 'error',\n        message: intake.panelMessage,\n      })",
      "        status: 'error',\n        message: errors[0]\n          ?? (payload.stage ? `Failed during ${payload.stage}.` : 'Slide generation failed.'),\n      })",
      "page.tsx:popups-hunk-7"
    ],
    [
      "      if (failedKind === 'refine') {\n        if (process.env.NEXT_PUBLIC_STUDIO_SLIDE_REGENERATE_ENABLED === 'true') rememberAddSlideV2Failed(addSlideV2Generated, payload.job_id, intake.addSlideMessage)\n        void composeViewerApiRef.current?.refineOverlayClear(payload.job_id).catch(error => {",
      "      if (failedKind === 'refine') {\n        if (process.env.NEXT_PUBLIC_STUDIO_SLIDE_REGENERATE_ENABLED === 'true') rememberAddSlideV2Failed(addSlideV2Generated, payload.job_id, errors[0] ?? (payload.stage ? `Failed during ${payload.stage}.` : undefined))\n        void composeViewerApiRef.current?.refineOverlayClear(payload.job_id).catch(error => {",
      "page.tsx:popups-hunk-8"
    ],
    [
      "        toast({\n          ...resolveSlideComposeErrorToast({\n            kind: 'refine',\n            rawError: errors[0],\n            stage: payload.stage,\n            source: 'ws',\n            jobId: payload.job_id,\n            cancelled: isCancelled,\n            alreadyLogged: true,\n          }),\n          variant: 'destructive',",
      "        toast({\n          title: 'Refine failed',\n          description: errors[0] ?? (payload.stage ? `Failed during ${payload.stage}.` : 'Slide refinement failed.'),\n          variant: 'destructive',",
      "page.tsx:popups-hunk-9"
    ],
    [
      "            status: 'error',\n            errors: intake.displayErrors,\n          },",
      "            status: 'error',\n            errors: errors.length > 0 ? errors : [`Slide Composer failed${payload.stage ? ` during ${payload.stage}` : ''}.`],\n          },",
      "page.tsx:popups-hunk-10"
    ],
    [
      "      toast({\n        ...resolveSlideComposeErrorToast({\n          kind: 'slide',\n          rawError: errors[0],\n          stage: payload.stage,\n          source: 'ws',\n          jobId: payload.job_id,\n          cancelled: isCancelled,\n          hasRetry: hasLiveCard,\n          alreadyLogged: true,\n        }),\n        variant: 'destructive',",
      "      toast({\n        title: 'Slide failed',\n        description: errors[0] ?? (payload.stage ? `Failed during ${payload.stage}.` : 'Slide Composer failed.'),\n        variant: 'destructive',",
      "page.tsx:popups-hunk-11"
    ],
    [
      "          errors: undefined,\n          submitRefusal: undefined,\n          request: retryRequest,",
      "          errors: undefined,\n          request: retryRequest,",
      "page.tsx:popups-hunk-12"
    ],
    [
      "          : data?.error ?? 'Slide Composer retry failed.'\n        const retryError = new Error(message) as Error & { httpStatus?: number; stage?: string }\n        retryError.httpStatus = response.status\n        if (typeof (data as { stage?: unknown } | null)?.stage === 'string') {\n          retryError.stage = (data as { stage: string }).stage\n        }\n        throw retryError\n      }",
      "          : data?.error ?? 'Slide Composer retry failed.'\n        throw new Error(message)\n      }",
      "page.tsx:popups-hunk-13"
    ],
    [
      "      clearSlideComposePoller(nextJobId)\n      const rawMessage = err instanceof Error ? err.message : 'Slide Composer retry failed.'\n      const retryErrMeta = err as { httpStatus?: number; stage?: string } | null\n      const retrySafe = sanitizeSlideComposeRetryFailure({\n        jobId: nextJobId,\n        stage: retryErrMeta?.stage ?? null,\n        httpStatus: retryErrMeta?.httpStatus ?? null,\n        rawError: rawMessage,\n      })\n      const message = retrySafe.message\n      setSlideComposeJobs(prev => {",
      "      clearSlideComposePoller(nextJobId)\n      const message = err instanceof Error ? err.message : 'Slide Composer retry failed.'\n      setSlideComposeJobs(prev => {",
      "page.tsx:popups-hunk-14"
    ],
    [
      "            errors: [message],\n            ...(retrySafe.submitRefusal ? { submitRefusal: true } : {}),\n          },",
      "            errors: [message],\n          },",
      "page.tsx:popups-hunk-15"
    ],
    [
      "    jobs: slideComposeJobs,\n    setJobs: update => setSlideComposeJobs(prev => sanitizeSlideComposeJobsRecord(typeof update === 'function' ? update(prev) : update)),\n    getViewerApi: () => composeViewerApiRef.current,",
      "    jobs: slideComposeJobs,\n    setJobs: setSlideComposeJobs,\n    getViewerApi: () => composeViewerApiRef.current,",
      "page.tsx:popups-hunk-16"
    ],
    [
      "    onFailed: (job, message) => {\n      const safeMessage = sanitizeSlideComposeFailsafeMessage({\n        jobId: job.job_id,\n        kind: job.kind ?? 'compose',\n        rawMessage: message,\n      })\n      setSlideComposePanelEvent({ jobId: job.job_id, status: 'error', message: safeMessage })\n      toast({ title: COMPOSE_JOB_FAILSAFE_TOAST_TITLE, description: safeMessage, variant: 'destructive' })\n    },",
      "    onFailed: (job, message) => {\n      setSlideComposePanelEvent({ jobId: job.job_id, status: 'error', message })\n      toast({ title: COMPOSE_JOB_FAILSAFE_TOAST_TITLE, description: message, variant: 'destructive' })\n    },",
      "page.tsx:popups-hunk-17"
    ],
    [
      "        lastProgressText: job.lastProgressText,\n        errors: job.status === 'error'\n          ? normalizeRestoredSlideComposeErrors(job.kind ?? 'compose', job.errors, {\n              submitRefusal: Boolean((job as { submitRefusal?: boolean }).submitRefusal),\n            })\n          : job.errors,\n        onRetry: handleRetrySlideCompose,",
      "        lastProgressText: job.lastProgressText,\n        errors: job.errors,\n        onRetry: handleRetrySlideCompose,",
      "page.tsx:popups-hunk-18"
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
