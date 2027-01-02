/**
 * Two Pop-ups (CA2-2595 §E): Safe "Slide failed" and "Refine failed" toasts.
 *
 * Switch: NEXT_PUBLIC_STUDIO_SAFE_SLIDE_ERROR_TOAST_ENABLED === 'true' (OFF default).
 * When ON, both pop-ups display ONLY the existing safe sentences while logging the
 * service's raw error text to console.error only (zero new PK copy, exact OFF parity).
 */

export const STUDIO_SAFE_SLIDE_ERROR_TOAST_FLAG = 'NEXT_PUBLIC_STUDIO_SAFE_SLIDE_ERROR_TOAST_ENABLED'

export const SAFE_SLIDE_FAILED_DESCRIPTION = "This slide couldn't be built. Retry to try again."
export const SAFE_REFINE_FAILED_DESCRIPTION = 'Slide refinement failed.'

export function isStudioSafeSlideErrorToastEnabled(): boolean {
  try {
    return process.env.NEXT_PUBLIC_STUDIO_SAFE_SLIDE_ERROR_TOAST_ENABLED === 'true'
  } catch {
    return false
  }
}

export interface SlideComposeErrorToastInput {
  kind: 'slide' | 'refine'
  rawError?: string | null
  stage?: string | null
  source: 'ws' | 'recovery'
  jobId?: string | null
  enabled?: boolean
  logError?: (...args: unknown[]) => void
}

export interface SlideComposeErrorToast {
  title: 'Slide failed' | 'Refine failed'
  description: string
}

export function resolveSlideComposeErrorToast(input: SlideComposeErrorToastInput): SlideComposeErrorToast {
  const { kind, rawError, stage, source, jobId } = input
  const title: 'Slide failed' | 'Refine failed' = kind === 'refine' ? 'Refine failed' : 'Slide failed'
  const enabled = input.enabled ?? isStudioSafeSlideErrorToastEnabled()

  if (enabled) {
    const logger = input.logError ?? console.error
    logger('[Slide Composer] Slide failure details:', {
      source,
      kind,
      jobId: jobId ?? null,
      stage: stage ?? null,
      error: rawError ?? null,
    })
    return {
      title,
      description: kind === 'refine' ? SAFE_REFINE_FAILED_DESCRIPTION : SAFE_SLIDE_FAILED_DESCRIPTION,
    }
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
