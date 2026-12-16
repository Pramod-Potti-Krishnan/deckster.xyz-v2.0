// G-PAY-1 (CA2-258): Own-Companion Generation Payment Gate — pure pricing, quote, idempotency,
// default-OFF switches, and strict UAT live-Stripe-key safety guard.
// Zero runtime imports so it runs identically in client, server, and offline tests.

export const STUDIO_COMPANION_PAYMENT_CLIENT_FLAG = 'NEXT_PUBLIC_STUDIO_COMPANION_PAYMENT_ENABLED' as const
export const STUDIO_COMPANION_PAYMENT_SERVER_FLAG = 'STUDIO_COMPANION_PAYMENT_ENABLED' as const
export const STUDIO_COMPANION_GENERATION_PRICE_CENTS_VAR = 'STUDIO_COMPANION_GENERATION_PRICE_CENTS' as const

export const DEFAULT_COMPANION_GENERATION_PRICE_CENTS = 500 // $5.00
export const MAX_COMPANION_GENERATION_PRICE_CENTS = 100_000 // $1,000.00 hard sanity ceiling

export function isCompanionPaymentClientEnabled(
  raw: unknown = process.env.NEXT_PUBLIC_STUDIO_COMPANION_PAYMENT_ENABLED,
): boolean {
  return raw === 'true'
}

export function isCompanionPaymentServerEnabled(
  raw: unknown = process.env.STUDIO_COMPANION_PAYMENT_ENABLED,
): boolean {
  return raw === 'true'
}

export const STUDIO_COMPANION_PAYMENT_CLIENT_ENABLED = isCompanionPaymentClientEnabled()
export const STUDIO_COMPANION_PAYMENT_SERVER_ENABLED = isCompanionPaymentServerEnabled()

export function resolveCompanionGenerationPriceCents(
  raw: unknown = process.env.STUDIO_COMPANION_GENERATION_PRICE_CENTS,
): number {
  if (typeof raw === 'number' && Number.isInteger(raw) && raw > 0 && raw <= MAX_COMPANION_GENERATION_PRICE_CENTS) {
    return raw
  }
  if (typeof raw === 'string' && /^\d+$/.test(raw.trim())) {
    const parsed = Number.parseInt(raw.trim(), 10)
    if (Number.isInteger(parsed) && parsed > 0 && parsed <= MAX_COMPANION_GENERATION_PRICE_CENTS) {
      return parsed
    }
  }
  return DEFAULT_COMPANION_GENERATION_PRICE_CENTS
}

/** Exact integer-cent USD formatter (zero floating-point rounding drift). */
export function formatUsdCents(cents: number): string {
  const safe = Number.isFinite(cents) ? Math.trunc(cents) : 0
  const negative = safe < 0
  const abs = Math.abs(safe)
  const dollars = Math.floor(abs / 100)
  const rem = abs % 100
  return `${negative ? '-' : ''}$${dollars}.${String(rem).padStart(2, '0')}`
}

// ---------------------------------------------------------------------------
// Strict UAT / non-prod Stripe live-key safety guard
// ---------------------------------------------------------------------------

export class LiveStripeKeyRefusedError extends Error {
  constructor(message = 'Live Stripe keys are refused outside production; use Stripe test mode (sk_test_).') {
    super(message)
    this.name = 'LiveStripeKeyRefusedError'
  }
}

export function isLiveStripeKey(key: unknown): boolean {
  return typeof key === 'string' && /^(sk|pk|rk)_live_/.test(key.trim())
}

export function isTestStripeKey(key: unknown): boolean {
  return typeof key === 'string' && /^(sk|pk|rk)_test_/.test(key.trim())
}

/**
 * Returns true if any deployment URL environment variable indicates a UAT host
 * (e.g. deckster-xyz-uat deployed via `vercel deploy --prebuilt --prod`).
 */
export function isUatEnvironmentUrl(
  env: Readonly<Record<string, string | undefined>> = process.env,
): boolean {
  const candidates = [
    env.VERCEL_PROJECT_PRODUCTION_URL,
    env.NEXT_PUBLIC_APP_URL,
    env.VERCEL_URL,
  ]
  return candidates.some((value) => typeof value === 'string' && /uat/i.test(value))
}

/**
 * Hard-refuses live Stripe keys (sk_live_ / pk_live_ / rk_live_) unless explicitly running in
 * non-UAT production (VERCEL_ENV === 'production' AND STUDIO_COMPANION_PAYMENT_ALLOW_LIVE === 'true'
 * AND none of VERCEL_PROJECT_PRODUCTION_URL / NEXT_PUBLIC_APP_URL / VERCEL_URL contains "uat").
 * On UAT, preview, test, and local dev ONLY test-mode keys (sk_test_) are permitted.
 */
export function assertSafeStripeKeyForEnvironment(
  stripeKey: unknown,
  env: Readonly<Record<string, string | undefined>> = process.env,
): void {
  if (typeof stripeKey !== 'string' || !stripeKey.trim()) {
    throw new Error('STRIPE_SECRET_KEY is not configured')
  }
  if (isLiveStripeKey(stripeKey)) {
    if (isUatEnvironmentUrl(env)) {
      throw new LiveStripeKeyRefusedError(
        'Live Stripe keys are refused on UAT hosts even when VERCEL_ENV=production; use Stripe test mode (sk_test_).',
      )
    }
    const liveExplicitlyAllowed =
      env.VERCEL_ENV === 'production' && env.STUDIO_COMPANION_PAYMENT_ALLOW_LIVE === 'true'
    if (!liveExplicitlyAllowed) {
      throw new LiveStripeKeyRefusedError()
    }
  }
}

// ---------------------------------------------------------------------------
// Pure integer-cent quote calculation & idempotency key helpers
// ---------------------------------------------------------------------------

export type CompanionPaymentMode = 'wallet_only' | 'shortfall_checkout'

export interface CompanionPaymentQuote {
  priceCents: number
  balanceCents: number
  creditsToDebitCents: number
  shortfallCents: number
  remainingBalanceAfterCents: number
  mode: CompanionPaymentMode
}

export function computeCompanionPaymentQuote(input: {
  priceCents: number
  balanceCents: number
}): CompanionPaymentQuote {
  if (!Number.isInteger(input.priceCents) || input.priceCents <= 0) {
    throw new Error('priceCents must be a positive integer')
  }
  const safeBalance = Number.isInteger(input.balanceCents) && input.balanceCents > 0 ? input.balanceCents : 0
  const creditsToDebitCents = Math.min(safeBalance, input.priceCents)
  const shortfallCents = Math.max(0, input.priceCents - safeBalance)
  const remainingBalanceAfterCents = safeBalance - creditsToDebitCents
  const mode: CompanionPaymentMode = shortfallCents === 0 ? 'wallet_only' : 'shortfall_checkout'
  return {
    priceCents: input.priceCents,
    balanceCents: safeBalance,
    creditsToDebitCents,
    shortfallCents,
    remainingBalanceAfterCents,
    mode,
  }
}

const INTENT_ID_RE = /^[a-zA-Z0-9_-]{8,96}$/

export function isValidGenerationIntentId(raw: unknown): raw is string {
  return typeof raw === 'string' && INTENT_ID_RE.test(raw)
}

export function walletDebitSourceRef(generationIntentId: string): string {
  return `companion_gen_debit:${generationIntentId}`
}

export function walletRefundSourceRef(generationIntentId: string): string {
  return `companion_gen_refund:${generationIntentId}`
}

export function stripeCheckoutIdempotencyKey(generationIntentId: string): string {
  return `companion_gen_checkout:${generationIntentId}`
}

export function stripeRefundIdempotencyKey(generationIntentId: string): string {
  return `companion_gen_stripe_refund:${generationIntentId}`
}
