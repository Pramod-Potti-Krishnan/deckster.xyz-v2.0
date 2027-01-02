/**
 * Two Pop-ups (CA2-2595 §E / CA2-2617 §C / Piece 186 R2):
 * Safe "Slide failed" and "Refine failed" error handling at failure intake & restore.
 *
 * Switch: NEXT_PUBLIC_STUDIO_SAFE_SLIDE_ERROR_TOAST_ENABLED === 'true' (OFF default).
 * When ON:
 *  - Logs { jobId, stage, error: slice(0, 300) } ONCE to console.error at intake.
 *  - Replaces the entire display `errors` array with the existing safe sentence for its kind
 *    so the slide strip, tooltip, details dialog, slide panel, Retry failed, failsafe, and
 *    Add Slide all consume safe state without per-component hacks and with NO raw stage fallback.
 *  - Reuses the same normalization on storage restore WITHOUT logging again.
 *  - For a cancelled job or missing card (no live Retry action), shows the title alone and
 *    never suggests "Retry to try again." without a live Retry action.
 *  - Keeps useful submit-time limit/access refusals (401/402/403/429) unchanged.
 * Zero new PK copy; exact OFF parity.
 */

export const STUDIO_SAFE_SLIDE_ERROR_TOAST_FLAG = 'NEXT_PUBLIC_STUDIO_SAFE_SLIDE_ERROR_TOAST_ENABLED'

export const SAFE_SLIDE_FAILED_DESCRIPTION = "This slide couldn't be built. Retry to try again."
export const SAFE_REFINE_FAILED_DESCRIPTION = 'Slide refinement failed.'
export const SAFE_SLIDE_ERROR_LOG_MAX_CHARS = 300

// Known existing failsafe sentences (lib/studio-compose-job-failsafe.ts) preserved verbatim on restore/failsafe.
const KNOWN_SAFE_SLIDE_MESSAGES = new Set<string>([
  SAFE_SLIDE_FAILED_DESCRIPTION,
  SAFE_REFINE_FAILED_DESCRIPTION,
  "This slide is taking much longer than expected. It may still show up; if it doesn't, retry it.",
  "We lost track of this slide, so it won't finish by itself. Retry to build it again.",
  "This slide finished but didn't appear here. Reload the page to see it, or retry.",
])

export function isStudioSafeSlideErrorToastEnabled(): boolean {
  try {
    return process.env.NEXT_PUBLIC_STUDIO_SAFE_SLIDE_ERROR_TOAST_ENABLED === 'true'
  } catch {
    return false
  }
}

export function truncateSlideErrorForConsole(rawError?: string | null): string | null {
  if (typeof rawError !== 'string') return null
  return rawError.length > SAFE_SLIDE_ERROR_LOG_MAX_CHARS
    ? rawError.slice(0, SAFE_SLIDE_ERROR_LOG_MAX_CHARS)
    : rawError
}

export function isKnownSafeSlideComposeMessage(message?: string | null): boolean {
  return typeof message === 'string' && KNOWN_SAFE_SLIDE_MESSAGES.has(message)
}

export function isSubmitTimeLimitOrAccessStatus(httpStatus?: number | null): boolean {
  return httpStatus === 401 || httpStatus === 402 || httpStatus === 403 || httpStatus === 429
}

export function logSlideComposeFailureOnce(input: {
  jobId?: string | null
  stage?: string | null
  rawError?: string | null
  logError?: (...args: unknown[]) => void
}): void {
  const logger = input.logError ?? console.error
  logger('[Slide Composer] Slide failure details:', {
    jobId: input.jobId ?? null,
    stage: input.stage ?? null,
    error: truncateSlideErrorForConsole(input.rawError),
  })
}

export function safeSlideComposeSentence(
  kind: 'slide' | 'compose' | 'refine',
  options?: { cancelled?: boolean; hasRetry?: boolean },
): string | undefined {
  if (options?.cancelled) return undefined
  if (kind === 'refine') return SAFE_REFINE_FAILED_DESCRIPTION
  if (options?.hasRetry === false) return undefined
  return SAFE_SLIDE_FAILED_DESCRIPTION
}

export interface SlideComposeErrorToastInput {
  kind: 'slide' | 'refine'
  rawError?: string | null
  stage?: string | null
  source: 'ws' | 'recovery'
  jobId?: string | null
  cancelled?: boolean
  hasRetry?: boolean
  alreadyLogged?: boolean
  enabled?: boolean
  logError?: (...args: unknown[]) => void
}

export interface SlideComposeErrorToast {
  title: 'Slide failed' | 'Refine failed'
  description?: string
}

export function resolveSlideComposeErrorToast(input: SlideComposeErrorToastInput): SlideComposeErrorToast {
  const { kind, rawError, stage, source, jobId, cancelled, hasRetry, alreadyLogged } = input
  const title: 'Slide failed' | 'Refine failed' = kind === 'refine' ? 'Refine failed' : 'Slide failed'
  const enabled = input.enabled ?? isStudioSafeSlideErrorToastEnabled()

  if (enabled) {
    if (!alreadyLogged) {
      logSlideComposeFailureOnce({
        jobId,
        stage,
        rawError,
        logError: input.logError,
      })
    }
    const description = safeSlideComposeSentence(kind, { cancelled, hasRetry })
    return description !== undefined ? { title, description } : { title }
  }

  if (source === 'recovery') {
    return {
      title,
      description: rawError ?? '',
    }
  }

  const fallback = kind === 'refine' ? SAFE_REFINE_FAILED_DESCRIPTION : 'Slide Composer failed.'
  return {
    title,
    description: rawError ?? (stage ? `Failed during ${stage}.` : fallback),
  }
}

export interface SlideComposeFailureIntakeInput {
  kind: 'compose' | 'refine'
  rawErrors: readonly string[]
  stage?: string | null
  source: 'ws' | 'recovery'
  jobId?: string | null
  cancelled?: boolean
  hasLiveCard?: boolean
  enabled?: boolean
  logError?: (...args: unknown[]) => void
}

export interface SlideComposeFailureIntakeResult {
  displayErrors: string[]
  panelMessage: string
  addSlideMessage: string | undefined
  toast: SlideComposeErrorToast
}

/**
 * Single intake point for failed/cancelled slide compose & refine jobs (WS + recovery).
 * Logs { jobId, stage, error: slice(0, 300) } ONCE when ON and replaces the whole
 * display `errors` array with the safe sentence (never leaking raw error or stage).
 */
export function intakeSlideComposeFailure(
  input: SlideComposeFailureIntakeInput,
): SlideComposeFailureIntakeResult {
  const { kind, rawErrors, stage, source, jobId, cancelled } = input
  const toastKind: 'slide' | 'refine' = kind === 'refine' ? 'refine' : 'slide'
  const enabled = input.enabled ?? isStudioSafeSlideErrorToastEnabled()
  const filteredRaw = rawErrors.filter((item): item is string => typeof item === 'string' && item.length > 0)
  const firstRaw = filteredRaw[0]
  const hasRetry = kind === 'refine' ? false : input.hasLiveCard !== false && !cancelled

  if (enabled) {
    logSlideComposeFailureOnce({
      jobId,
      stage,
      rawError: firstRaw ?? null,
      logError: input.logError,
    })
    const safeSentence = safeSlideComposeSentence(kind, { cancelled, hasRetry })
    const titleFallback = kind === 'refine' ? 'Refine failed' : 'Slide failed'
    return {
      displayErrors: safeSentence ? [safeSentence] : [],
      panelMessage: safeSentence ?? titleFallback,
      addSlideMessage: safeSentence ?? titleFallback,
      toast: resolveSlideComposeErrorToast({
        kind: toastKind,
        rawError: firstRaw,
        stage,
        source,
        jobId,
        cancelled,
        hasRetry,
        alreadyLogged: true,
        enabled: true,
      }),
    }
  }

  const displayErrors =
    source === 'recovery'
      ? (filteredRaw.length > 0 ? filteredRaw : [`Slide Composer ${cancelled ? 'cancelled' : 'error'}.`])
      : (filteredRaw.length > 0 ? filteredRaw : [`Slide Composer failed${stage ? ` during ${stage}` : ''}.`])
  const panelMessage = firstRaw ?? (stage ? `Failed during ${stage}.` : 'Slide generation failed.')
  const addSlideMessage =
    source === 'recovery'
      ? displayErrors[0]
      : (firstRaw ?? (stage ? `Failed during ${stage}.` : undefined))
  return {
    displayErrors,
    panelMessage,
    addSlideMessage,
    toast: resolveSlideComposeErrorToast({
      kind: toastKind,
      rawError: source === 'recovery' ? displayErrors[0] : firstRaw,
      stage,
      source,
      jobId,
      enabled: false,
    }),
  }
}

/**
 * Pure normalization for restored / already-pending error records (ZERO console logging).
 * Preserves empty arrays (cancelled), known failsafe sentences, and submit-time refusals,
 * replacing any raw error array with the safe sentence for the job kind.
 */
export function normalizeRestoredSlideComposeErrors(
  kind: 'compose' | 'refine' | undefined,
  errors: readonly string[] | undefined,
  options?: { enabled?: boolean; submitRefusal?: boolean },
): string[] | undefined {
  const enabled = options?.enabled ?? isStudioSafeSlideErrorToastEnabled()
  if (!enabled || options?.submitRefusal) {
    return errors ? errors.slice() : undefined
  }
  if (!errors || errors.length === 0) return []
  if (errors.length === 1 && isKnownSafeSlideComposeMessage(errors[0])) {
    return [errors[0]]
  }
  return [kind === 'refine' ? SAFE_REFINE_FAILED_DESCRIPTION : SAFE_SLIDE_FAILED_DESCRIPTION]
}

export function sanitizeSlideComposeJobsRecord<
  TJob extends { kind?: 'compose' | 'refine'; status: string; errors?: string[]; submitRefusal?: boolean },
>(
  jobs: Record<string, TJob>,
  enabled?: boolean,
): Record<string, TJob> {
  const isOn = enabled ?? isStudioSafeSlideErrorToastEnabled()
  if (!isOn) return jobs
  let changed = false
  const next: Record<string, TJob> = {}
  for (const [id, job] of Object.entries(jobs)) {
    if (job.status === 'error' && !job.submitRefusal && job.errors && job.errors.length > 0) {
      const normalized = normalizeRestoredSlideComposeErrors(job.kind, job.errors, { enabled: true })
      if (
        !normalized ||
        normalized.length !== job.errors.length ||
        normalized.some((val, idx) => val !== job.errors?.[idx])
      ) {
        next[id] = { ...job, errors: normalized }
        changed = true
        continue
      }
    }
    next[id] = job
  }
  return changed ? next : jobs
}

export function sanitizeSlideComposeFailsafeMessage(input: {
  jobId?: string | null
  kind?: 'compose' | 'refine'
  rawMessage: string
  enabled?: boolean
  logError?: (...args: unknown[]) => void
}): string {
  const enabled = input.enabled ?? isStudioSafeSlideErrorToastEnabled()
  if (!enabled || isKnownSafeSlideComposeMessage(input.rawMessage)) {
    return input.rawMessage
  }
  logSlideComposeFailureOnce({
    jobId: input.jobId,
    stage: null,
    rawError: input.rawMessage,
    logError: input.logError,
  })
  return input.kind === 'refine' ? SAFE_REFINE_FAILED_DESCRIPTION : SAFE_SLIDE_FAILED_DESCRIPTION
}

export function sanitizeSlideComposeRetryFailure(input: {
  jobId?: string | null
  stage?: string | null
  httpStatus?: number | null
  rawError: string
  enabled?: boolean
  logError?: (...args: unknown[]) => void
}): { message: string; submitRefusal: boolean } {
  const enabled = input.enabled ?? isStudioSafeSlideErrorToastEnabled()
  const submitRefusal = isSubmitTimeLimitOrAccessStatus(input.httpStatus)
  if (!enabled || submitRefusal) {
    return { message: input.rawError, submitRefusal }
  }
  logSlideComposeFailureOnce({
    jobId: input.jobId,
    stage: input.stage ?? null,
    rawError: input.rawError,
    logError: input.logError,
  })
  return { message: SAFE_SLIDE_FAILED_DESCRIPTION, submitRefusal: false }
}
