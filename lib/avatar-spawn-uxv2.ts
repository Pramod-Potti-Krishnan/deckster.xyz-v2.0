// OWNER-F (CA2-258): Studio Step B UXV-2 / AV-G9 / G-PAY-1 pure seam (import-free, zero DOM/React, zero console.*).
// Default-OFF behind NEXT_PUBLIC_STUDIO_AVATAR_SPAWN_UXV2_ENABLED === 'true' paired with NEXT_PUBLIC_STUDIO_V4_SHELL === 'true'.
// Enforces:
//   - AV-G9.1: zero internal jargon (pose names, counts, thumbnails, model/provider names, or per-picture prices) in user-facing copy.
//   - AV-G9.2: 3 generic progress stages ('Preparing', 'Drawing your companion', 'Finishing touches') and 0 intermediate images before review.
//   - AV-G9.3 & G-PAY-1: single-credit total cost + credits/shortfall payment plan + payment-first generation gate + single-refund idempotency.

export const AVATAR_SPAWN_UXV2_FLAG = 'NEXT_PUBLIC_STUDIO_AVATAR_SPAWN_UXV2_ENABLED'

/** Build-time client flag: shell and UXV-2 env literals must both be the exact string "true". */
export const AVATAR_SPAWN_UXV2_ENABLED =
  typeof process !== 'undefined' &&
  process.env.NEXT_PUBLIC_STUDIO_V4_SHELL === 'true' &&
  process.env.NEXT_PUBLIC_STUDIO_AVATAR_SPAWN_UXV2_ENABLED === 'true'

/** Pure flag evaluator on any env record: exact "true" for both shell and UXV-2 flag. */
export function avatarSpawnUxv2On(env: Record<string, string | undefined>): boolean {
  return (
    env.NEXT_PUBLIC_STUDIO_V4_SHELL === 'true' &&
    env[AVATAR_SPAWN_UXV2_FLAG] === 'true'
  )
}

// ---- AV-G9.2: generic progress mapping & zero intermediate images ----------------------------------------------

export const UXV2_GENERIC_STAGES = [
  'Preparing',
  'Drawing your companion',
  'Finishing touches',
] as const

export type Uxv2GenericStage = (typeof UXV2_GENERIC_STAGES)[number]

/** Hard invariant: generated images are NEVER painted during build before final review. */
export const UXV2_SHOW_INTERMEDIATE_IMAGES = false as const

/** Maps every internal spawn pipeline stage to one of the 3 plain generic stages. Never leaks internal stage names. */
export function mapSpawnStageToGenericStage(stage: string): Uxv2GenericStage {
  const normalized = typeof stage === 'string' ? stage.trim().toLowerCase() : ''
  switch (normalized) {
    case 'intake':
    case 'consent':
    case 'upload':
    case 'queued':
    case 'preparing':
      return 'Preparing'
    case 'masters':
    case 'pick':
    case 'building':
      return 'Drawing your companion'
    case 'finalizing':
    case 'ready':
      return 'Finishing touches'
    default:
      return 'Preparing'
  }
}

export function uxv2StageIndex(stage: Uxv2GenericStage): number {
  return UXV2_GENERIC_STAGES.indexOf(stage)
}

export function clampUxv2Progress(progress: number): number {
  if (typeof progress !== 'number' || !Number.isFinite(progress)) return 0
  return Math.min(100, Math.max(0, Math.round(progress)))
}

// ---- AV-G9.3 & G-PAY-1: single-credit cost & payment/shortfall state machine -----------------------------------

export const UXV2_DEFAULT_BUILD_CREDITS = 1000
export const UXV2_REDRAW_CREDITS = 500
export const UXV2_COST_SUMMARY_COPY = 'your own clay companion, ready to present'

export type Uxv2PaymentMode = 'credits_only' | 'credits_plus_shortfall'

export interface Uxv2PaymentPlan {
  mode: Uxv2PaymentMode
  costCredits: number
  balanceCredits: number
  debitCredits: number
  shortfallCredits: number
}

/** Computes how much comes from existing credit balance vs top-up shortfall for G-PAY-1. */
export function computeUxv2PaymentPlan(input: {
  balanceCredits: number
  costCredits: number
}): Uxv2PaymentPlan {
  const costCredits =
    typeof input.costCredits === 'number' && Number.isFinite(input.costCredits)
      ? Math.max(0, Math.floor(input.costCredits))
      : 0
  const safeBalance =
    typeof input.balanceCredits === 'number' && Number.isFinite(input.balanceCredits)
      ? Math.max(0, Math.floor(input.balanceCredits))
      : 0

  if (safeBalance >= costCredits) {
    return {
      mode: 'credits_only',
      costCredits,
      balanceCredits: safeBalance,
      debitCredits: costCredits,
      shortfallCredits: 0,
    }
  }
  return {
    mode: 'credits_plus_shortfall',
    costCredits,
    balanceCredits: safeBalance,
    debitCredits: safeBalance,
    shortfallCredits: costCredits - safeBalance,
  }
}

export type Uxv2PaymentGatePhase =
  | 'idle'
  | 'awaiting_payment'
  | 'paid_ready'
  | 'generating'
  | 'succeeded'
  | 'failed'
  | 'cancelled'

export interface Uxv2PaymentGateState {
  phase: Uxv2PaymentGatePhase
  plan: Uxv2PaymentPlan
  chargedCredits: number
  canStartGeneration: boolean
  refundNeeded: boolean
  refundIssued: boolean
  refundCount: number
  transactionId: string | null
}

export type Uxv2PaymentGateEvent =
  | { type: 'confirm_cost' }
  | { type: 'debit_or_payment_succeeded'; transactionId?: string }
  | { type: 'debit_or_payment_failed' }
  | { type: 'start_generation' }
  | { type: 'generation_succeeded' }
  | { type: 'generation_failed' }
  | { type: 'refund_issued' }
  | { type: 'cancel' }

export function createInitialUxv2PaymentGateState(plan: Uxv2PaymentPlan): Uxv2PaymentGateState {
  return {
    phase: 'idle',
    plan,
    chargedCredits: 0,
    canStartGeneration: false,
    refundNeeded: false,
    refundIssued: false,
    refundCount: 0,
    transactionId: null,
  }
}

/**
 * Pure payment gate reducer for G-PAY-1:
 *  - Generation can start ONLY after `debit_or_payment_succeeded` (`canStartGeneration === true`).
 *  - Cancellation before payment succeeds triggers 0 charges and 0 refunds.
 *  - Failure after charge marks `refundNeeded = true` ONCE; `refundIssued` idempotency guard guarantees 0 duplicate refunds.
 */
export function reduceUxv2PaymentGate(
  state: Uxv2PaymentGateState,
  event: Uxv2PaymentGateEvent,
): Uxv2PaymentGateState {
  switch (event.type) {
    case 'confirm_cost': {
      if (state.phase !== 'idle') return state
      return {
        ...state,
        phase: 'awaiting_payment',
        canStartGeneration: false,
      }
    }
    case 'debit_or_payment_succeeded': {
      if (state.phase !== 'idle' && state.phase !== 'awaiting_payment') return state
      const txId =
        typeof event.transactionId === 'string' && event.transactionId.trim().length > 0
          ? event.transactionId.trim()
          : state.transactionId
      return {
        ...state,
        phase: 'paid_ready',
        chargedCredits: state.plan.costCredits,
        canStartGeneration: true,
        refundNeeded: false,
        transactionId: txId,
      }
    }
    case 'debit_or_payment_failed': {
      if (state.phase !== 'awaiting_payment') return state
      return {
        ...state,
        phase: 'idle',
        chargedCredits: 0,
        canStartGeneration: false,
        refundNeeded: false,
      }
    }
    case 'start_generation': {
      if (state.phase !== 'paid_ready' || !state.canStartGeneration) return state
      return {
        ...state,
        phase: 'generating',
        canStartGeneration: true,
      }
    }
    case 'generation_succeeded': {
      if (state.phase !== 'generating') return state
      return {
        ...state,
        phase: 'succeeded',
        canStartGeneration: false,
        refundNeeded: false,
      }
    }
    case 'generation_failed': {
      if (state.phase !== 'paid_ready' && state.phase !== 'generating') return state
      const needsRefund = state.chargedCredits > 0 && !state.refundIssued
      return {
        ...state,
        phase: 'failed',
        canStartGeneration: false,
        refundNeeded: needsRefund,
      }
    }
    case 'refund_issued': {
      if (!state.refundNeeded || state.refundIssued) return state
      return {
        ...state,
        refundNeeded: false,
        refundIssued: true,
        refundCount: state.refundCount + 1,
      }
    }
    case 'cancel': {
      if (state.phase === 'succeeded' || state.phase === 'cancelled' || state.phase === 'failed') {
        return state
      }
      if (state.phase === 'idle' || state.phase === 'awaiting_payment') {
        return {
          ...state,
          phase: 'cancelled',
          chargedCredits: 0,
          canStartGeneration: false,
          refundNeeded: false,
        }
      }
      const needsRefund = state.chargedCredits > 0 && !state.refundIssued
      return {
        ...state,
        phase: 'cancelled',
        canStartGeneration: false,
        refundNeeded: needsRefund,
      }
    }
    default:
      return state
  }
}

// ---- AV-G9.1: user-facing copy & forbidden copy scanner --------------------------------------------------------

export const UXV2_REVIEW_ACTIONS = {
  accept: 'Accept',
  redraw: 'Redraw',
} as const

export const UXV2_COPY = Object.freeze({
  costTitle: 'Create your clay companion',
  redrawTitle: 'Redraw your clay companion',
  costSummary: UXV2_COST_SUMMARY_COPY,
  confirmAction: 'Continue',
  shortfallAction: 'Continue to payment',
  cancelAction: 'Cancel',
  reviewTitle: 'Your companion is ready to review',
  reviewNote: 'Check how your clay companion looks before saving it.',
  reviewPreviewAlt: 'Your finished clay companion',
  acceptAction: UXV2_REVIEW_ACTIONS.accept,
  redrawAction: UXV2_REVIEW_ACTIONS.redraw,
})

export interface Uxv2ForbiddenCopyRule {
  readonly id: string
  readonly pattern: RegExp
}

export interface Uxv2ForbiddenCopyHit {
  ruleId: string
  match: string
}

export const UXV2_FORBIDDEN_COPY_RULES: readonly Uxv2ForbiddenCopyRule[] = Object.freeze([
  {
    id: 'pose_word',
    pattern: /\bposes?\b/i,
  },
  {
    id: 'thumbnail_word',
    pattern: /\bthumbnails?\b/i,
  },
  {
    id: 'pose_identifier',
    pattern: /\b(?:neutral_still|neutral_smile|talk_closed|talk_small|talk_medium|talk_wide|gesture_open|gesture_point|gesture_think|listen_nod|idle_breathe|wave_hello|master_portrait|candidate_\d+)\b/i,
  },
  {
    id: 'asset_count',
    pattern: /\b\d+\s*(?:poses?|pictures?|images?|frames?|looks?|candidates?|masters?|sprites?)\b/i,
  },
  {
    id: 'model_or_provider',
    pattern: /\b(?:openai|gemini|gpt(?:-[\w.-]+)?|dall-?e(?:\s*\d)?|imagen(?:\s*\d)?|midjourney|anthropic|claude)\b/i,
  },
  {
    id: 'per_picture_price',
    pattern: /(?:per|each|\/)\s*(?:picture|image|pose|frame|look)\b/i,
  },
])

/** Scans any user-facing text for AV-G9.1 forbidden terms. Empty array means clean. */
export function scanUxv2ForbiddenCopy(text: string): Uxv2ForbiddenCopyHit[] {
  if (typeof text !== 'string' || text.length === 0) return []
  const hits: Uxv2ForbiddenCopyHit[] = []
  for (const rule of UXV2_FORBIDDEN_COPY_RULES) {
    const match = rule.pattern.exec(text)
    if (match) {
      hits.push({ ruleId: rule.id, match: match[0] })
    }
  }
  return hits
}

/** Collects every static user-facing UXV-2 string so proofs can verify 0 forbidden hits. */
export function uxv2UserFacingStrings(): readonly string[] {
  return [
    ...UXV2_GENERIC_STAGES,
    UXV2_COST_SUMMARY_COPY,
    UXV2_REVIEW_ACTIONS.accept,
    UXV2_REVIEW_ACTIONS.redraw,
    UXV2_COPY.costTitle,
    UXV2_COPY.redrawTitle,
    UXV2_COPY.confirmAction,
    UXV2_COPY.shortfallAction,
    UXV2_COPY.cancelAction,
    UXV2_COPY.reviewTitle,
    UXV2_COPY.reviewNote,
    UXV2_COPY.reviewPreviewAlt,
  ]
}
