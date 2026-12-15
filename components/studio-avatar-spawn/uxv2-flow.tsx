'use client'

// OWNER-F (CA2-258): Studio Step B UXV-2 / AV-G9 / G-PAY-1 presentation components.
// Plain React components (no network, no console.*, no intermediate thumbnails during build).
// Strictly gated behind NEXT_PUBLIC_STUDIO_AVATAR_SPAWN_UXV2_ENABLED === 'true' (default OFF).

import {
  AVATAR_SPAWN_UXV2_ENABLED,
  UXV2_COPY,
  UXV2_COST_SUMMARY_COPY,
  UXV2_DEFAULT_BUILD_CREDITS,
  UXV2_GENERIC_STAGES,
  UXV2_REDRAW_CREDITS,
  UXV2_REVIEW_ACTIONS,
  UXV2_SHOW_INTERMEDIATE_IMAGES,
  clampUxv2Progress,
  computeUxv2PaymentPlan,
  mapSpawnStageToGenericStage,
  uxv2StageIndex,
  type Uxv2PaymentPlan,
} from '@/lib/avatar-spawn-uxv2'

function formatCredits(credits: number): string {
  const safe = Number.isFinite(credits) ? Math.max(0, Math.floor(credits)) : 0
  return `${safe.toLocaleString('en-US')} credits`
}

export interface Uxv2CostConfirmCardProps {
  plan: Uxv2PaymentPlan
  isRedraw?: boolean
  busy?: boolean
  onConfirm: () => void
  onCancel: () => void
  onShortfallCheckout?: (shortfallCredits: number) => void
}

/**
 * AV-G9.3 & G-PAY-1 cost confirmation card:
 * Shows the exact single credit total + plain summary copy + credits/shortfall breakdown.
 */
export function Uxv2CostConfirmCard({
  plan,
  isRedraw = false,
  busy = false,
  onConfirm,
  onCancel,
  onShortfallCheckout,
}: Uxv2CostConfirmCardProps) {
  const title = isRedraw ? UXV2_COPY.redrawTitle : UXV2_COPY.costTitle
  const isShortfall = plan.mode === 'credits_plus_shortfall' && plan.shortfallCredits > 0

  const handlePrimary = () => {
    if (isShortfall && onShortfallCheckout) {
      onShortfallCheckout(plan.shortfallCredits)
      return
    }
    onConfirm()
  }

  return (
    <section
      className="sas-card"
      data-sas-uxv2="cost-confirm"
      data-sas-uxv2-payment-mode={plan.mode}
      aria-labelledby="sas-uxv2-cost-title"
    >
      <h2 id="sas-uxv2-cost-title">{title}</h2>
      <p className="sas-uxv2-total" data-sas-uxv2-part="cost-total">
        <strong>{formatCredits(plan.costCredits)}</strong>
        {' — '}
        <span>{UXV2_COST_SUMMARY_COPY}</span>
      </p>
      <div className="sas-uxv2-breakdown" data-sas-uxv2-part="payment-breakdown">
        {isShortfall ? (
          <>
            <p className="sas-note" data-sas-uxv2-part="credits-debit">
              From your balance: {formatCredits(plan.debitCredits)}
            </p>
            <p className="sas-note" data-sas-uxv2-part="credits-shortfall">
              Additional payment needed: {formatCredits(plan.shortfallCredits)}
            </p>
          </>
        ) : (
          <p className="sas-note" data-sas-uxv2-part="credits-debit">
            From your balance: {formatCredits(plan.debitCredits)} ({formatCredits(plan.balanceCredits)} available)
          </p>
        )}
      </div>
      <div className="sas-actions">
        <button
          type="button"
          className="sas-primary"
          data-sas-uxv2-action={isShortfall ? 'shortfall-pay' : 'confirm-cost'}
          disabled={busy}
          onClick={handlePrimary}
        >
          {isShortfall ? UXV2_COPY.shortfallAction : UXV2_COPY.confirmAction}
        </button>
        <button
          type="button"
          className="sas-secondary"
          data-sas-uxv2-action="cancel"
          disabled={busy}
          onClick={onCancel}
        >
          {UXV2_COPY.cancelAction}
        </button>
      </div>
    </section>
  )
}

export interface Uxv2GenericProgressCardProps {
  stage: string
  progress: number
  busy?: boolean
  onCancel?: () => void
}

/**
 * AV-G9.2 generic progress card:
 * Displays one progress bar + 3 generic stage labels only.
 * Hard invariant: renders 0 <img> tags before final review (UXV2_SHOW_INTERMEDIATE_IMAGES === false).
 */
export function Uxv2GenericProgressCard({
  stage,
  progress,
  busy = false,
  onCancel,
}: Uxv2GenericProgressCardProps) {
  const genericStage = mapSpawnStageToGenericStage(stage)
  const activeIndex = uxv2StageIndex(genericStage)
  const pct = clampUxv2Progress(progress)

  return (
    <section
      className="sas-card"
      data-sas-uxv2="progress"
      data-sas-uxv2-stage={genericStage}
      data-sas-uxv2-intermediate-images={String(UXV2_SHOW_INTERMEDIATE_IMAGES)}
      aria-labelledby="sas-uxv2-progress-title"
      aria-busy="true"
    >
      <h2 id="sas-uxv2-progress-title">{genericStage}</h2>
      <div
        className="sas-track"
        role="progressbar"
        aria-label={genericStage}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
      >
        <div className="sas-fill" style={{ width: `${pct}%` }} />
      </div>
      <ol className="sas-steps" aria-label="Companion build stages">
        {UXV2_GENERIC_STAGES.map((label, index) => (
          <li
            key={label}
            data-done={index < activeIndex ? 'true' : undefined}
            aria-current={index === activeIndex ? 'step' : undefined}
          >
            {label}
          </li>
        ))}
      </ol>
      {onCancel ? (
        <div className="sas-actions">
          <button
            type="button"
            className="sas-secondary"
            data-sas-uxv2-action="cancel"
            disabled={busy}
            onClick={onCancel}
          >
            {UXV2_COPY.cancelAction}
          </button>
        </div>
      ) : null}
    </section>
  )
}

export interface Uxv2ReviewCardProps {
  previewUrl: string | null
  redrawCostCredits?: number
  busy?: boolean
  onAccept: () => void
  onRedraw: () => void
}

/**
 * AV-G9.1 / AV-G9.2 review card:
 * Shows ONLY the finished companion preview plus Accept and Redraw actions.
 */
export function Uxv2ReviewCard({
  previewUrl,
  redrawCostCredits = UXV2_REDRAW_CREDITS,
  busy = false,
  onAccept,
  onRedraw,
}: Uxv2ReviewCardProps) {
  const safePreview = typeof previewUrl === 'string' && previewUrl.trim().length > 0 ? previewUrl.trim() : null

  return (
    <section
      className="sas-card"
      data-sas-uxv2="review"
      aria-labelledby="sas-uxv2-review-title"
    >
      <h2 id="sas-uxv2-review-title">{UXV2_COPY.reviewTitle}</h2>
      {safePreview ? (
        <img
          className="sas-preview"
          data-sas-uxv2-preview="finished"
          src={safePreview}
          alt={UXV2_COPY.reviewPreviewAlt}
        />
      ) : null}
      <p className="sas-note" data-sas-uxv2-part="review-note">
        {UXV2_COPY.reviewNote}
      </p>
      <p className="sas-note" data-sas-uxv2-part="redraw-cost">
        Redraw cost: {formatCredits(redrawCostCredits)}
      </p>
      <div className="sas-actions">
        <button
          type="button"
          className="sas-primary"
          data-sas-uxv2-action="accept"
          disabled={busy}
          onClick={onAccept}
        >
          {UXV2_REVIEW_ACTIONS.accept}
        </button>
        <button
          type="button"
          className="sas-secondary"
          data-sas-uxv2-action="redraw"
          disabled={busy}
          onClick={onRedraw}
        >
          {UXV2_REVIEW_ACTIONS.redraw}
        </button>
      </div>
    </section>
  )
}

export interface Uxv2FlowProps {
  enabled?: boolean
  step: 'cost' | 'progress' | 'review'
  plan?: Uxv2PaymentPlan
  isRedraw?: boolean
  stage?: string
  progress?: number
  previewUrl?: string | null
  redrawCostCredits?: number
  busy?: boolean
  onConfirm?: () => void
  onCancel?: () => void
  onShortfallCheckout?: (shortfallCredits: number) => void
  onAccept?: () => void
  onRedraw?: () => void
}

const noop = () => {}

/** Flag-gated top-level UXV-2 flow wrapper. Renders null when default-OFF flag is not enabled. */
export function Uxv2Flow({
  enabled,
  step,
  plan,
  isRedraw = false,
  stage = 'intake',
  progress = 0,
  previewUrl = null,
  redrawCostCredits = UXV2_REDRAW_CREDITS,
  busy = false,
  onConfirm = noop,
  onCancel = noop,
  onShortfallCheckout,
  onAccept = noop,
  onRedraw = noop,
}: Uxv2FlowProps) {
  const active = typeof enabled === 'boolean' ? enabled : AVATAR_SPAWN_UXV2_ENABLED
  if (!active) return null

  if (step === 'cost') {
    const resolvedPlan =
      plan ?? computeUxv2PaymentPlan({ balanceCredits: 0, costCredits: isRedraw ? redrawCostCredits : UXV2_DEFAULT_BUILD_CREDITS })
    return (
      <Uxv2CostConfirmCard
        plan={resolvedPlan}
        isRedraw={isRedraw}
        busy={busy}
        onConfirm={onConfirm}
        onCancel={onCancel}
        onShortfallCheckout={onShortfallCheckout}
      />
    )
  }

  if (step === 'progress') {
    return (
      <Uxv2GenericProgressCard
        stage={stage}
        progress={progress}
        busy={busy}
        onCancel={onCancel}
      />
    )
  }

  return (
    <Uxv2ReviewCard
      previewUrl={previewUrl}
      redrawCostCredits={redrawCostCredits}
      busy={busy}
      onAccept={onAccept}
      onRedraw={onRedraw}
    />
  )
}
