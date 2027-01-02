/**
 * Build-quota decision: the one predicate behind "may this user start a paid
 * Director turn?" (R-20261007-frontend-15; contract F-quota-bq-claim v1).
 *
 * PURE: no database, no server-only imports, so it is importable anywhere and
 * testable offline. The server fills it from the LIVE database (see
 * `build-quota-claim.ts`); it never takes a tier, approval or wallet from the
 * NextAuth session JWT (those fields are client-writable on `update()`,
 * R-20261007-frontend-14).
 *
 * `isBuildBlockedByQuota` is exactly the condition Studio's browser gate
 * (`preflightDirectorTurn` in app/builder/page.tsx) blocks on:
 *   (dailyAt || weeklyAt) && walletBalanceCents <= 0
 * `scripts/test-ws-bq-claim.mjs` extracts that condition from page.tsx and
 * runs it against this function on the same fixtures, so the two cannot drift.
 */
import type { QuotaStatus } from '@/lib/quota/quota'

export const BQ_CLAIM_VERSION = 1

export const WS_BQ_CLAIM_FLAG = 'DECKSTER_WS_BQ_CLAIM_ENABLED'

/**
 * Server env flag, read at runtime (never NEXT_PUBLIC), default off. Kept here,
 * free of the database client, so light routes such as /api/version can report it.
 */
export function isWsBqClaimEnabled(): boolean {
  return process.env.DECKSTER_WS_BQ_CLAIM_ENABLED === 'true'
}

export const STUDIO_BUILD_QUOTA_STRICT_FLAG = 'STUDIO_BUILD_QUOTA_STRICT_ENABLED'
export const STUDIO_BUILD_QUOTA_STRICT_CLIENT_FLAG = 'NEXT_PUBLIC_STUDIO_BUILD_QUOTA_STRICT_ENABLED'

export function isBuildQuotaStrictEnabled(): boolean {
  try {
    return (
      typeof process !== 'undefined' &&
      (process.env.STUDIO_BUILD_QUOTA_STRICT_ENABLED === 'true' ||
        process.env.DIRECTOR_REST_BUILD_QUOTA_ENFORCED_ENABLED === 'true')
    )
  } catch {
    return false
  }
}

export function isBuildQuotaStrictClientEnabled(): boolean {
  try {
    return typeof process !== 'undefined' && process.env.NEXT_PUBLIC_STUDIO_BUILD_QUOTA_STRICT_ENABLED === 'true'
  } catch {
    return false
  }
}

export type BuildQuotaReason = 'plan_required' | 'daily_limit' | 'weekly_limit' | 'monthly_limit' | 'unverified'

/** The signed `bq` field carried inside the Director WS token (contract §1). */
export interface BuildQuotaClaim {
  v: typeof BQ_CLAIM_VERSION
  /** true = may start a paid turn; false = refused (see `r`); null = could not decide. */
  ok: boolean | null
  r: BuildQuotaReason | null
  /** The LIVE tier read from the database at mint, always one of free / starter / pro / premium (a stored value outside those reads as free); null only when that read failed. */
  tier: string | null
  /** ISO-8601 UTC time the limiting window resets; null when not applicable. */
  reset: string | null
}

export type BuildQuotaInput = Pick<
  QuotaStatus,
  'tier' | 'flags' | 'walletBalanceCents' | 'resetAt'
> & {
  caps: Pick<QuotaStatus['caps'], 'monthlyCents'> &
    Partial<Pick<QuotaStatus['caps'], 'dailyCents' | 'weeklyCents'>>
  spent?: QuotaStatus['spent']
}

/** Pure cap check mirroring fitsWithinCaps (kept dependency-free for client & server callers). */
export function fitsWithinStrictCaps(
  caps: { dailyCents?: number; weeklyCents?: number; monthlyCents: number },
  spent: { dailyCents?: number; weeklyCents?: number; monthlyCents: number },
  costCents: number,
  monthlyOnly: boolean,
): boolean {
  if (!(caps.monthlyCents > 0)) return false
  if (monthlyOnly) return spent.monthlyCents + costCents <= caps.monthlyCents
  const dailyOk =
    typeof caps.dailyCents === 'number' && typeof spent.dailyCents === 'number'
      ? spent.dailyCents + costCents <= caps.dailyCents
      : true
  const weeklyOk =
    typeof caps.weeklyCents === 'number' && typeof spent.weeklyCents === 'number'
      ? spent.weeklyCents + costCents <= caps.weeklyCents
      : true
  return dailyOk && weeklyOk && spent.monthlyCents + costCents <= caps.monthlyCents
}

/** A plan cap is fully used AND no prepaid reserve covers the overflow. */
export function isBuildBlockedByQuota(
  q: Pick<BuildQuotaInput, 'flags' | 'walletBalanceCents'> &
    Partial<Pick<BuildQuotaInput, 'caps' | 'spent' | 'resetAt'>>,
  options?: { strict?: boolean; monthlyOnly?: boolean },
): boolean {
  const strict =
    options?.strict ??
    (isBuildQuotaStrictEnabled() || isBuildQuotaStrictClientEnabled())
  if (!strict) {
    return (q.flags.dailyAt || q.flags.weeklyAt) && q.walletBalanceCents <= 0
  }
  const hasPositiveReserve =
    typeof q.walletBalanceCents === 'number' &&
    Number.isFinite(q.walletBalanceCents) &&
    q.walletBalanceCents > 0
  if (hasPositiveReserve) return false

  let envMonthlyOnly = false
  try {
    envMonthlyOnly = typeof process !== 'undefined' && process.env.WALLET_DEBIT_SOURCE === 'flat_strict'
  } catch {
    envMonthlyOnly = false
  }
  const monthlyOnly =
    options?.monthlyOnly === true ||
    envMonthlyOnly ||
    ((typeof q.flags.monthlyAt === 'boolean' || typeof q.resetAt?.monthly === 'string') &&
      !q.flags.dailyAt &&
      !q.flags.weeklyAt)

  if (monthlyOnly) {
    if (q.caps && q.spent && typeof q.spent.monthlyCents === 'number') {
      return !fitsWithinStrictCaps(q.caps, q.spent, 1, true)
    }
    return Boolean(q.flags.monthlyAt) || (q.caps ? q.caps.monthlyCents <= 0 : false)
  }

  if (q.flags.dailyAt || q.flags.weeklyAt || q.flags.monthlyAt) return true
  if (q.caps && q.spent && typeof q.spent.monthlyCents === 'number') {
    return !fitsWithinStrictCaps(q.caps, q.spent, 1, false)
  }
  return false
}

/**
 * Map a live quota picture to the claim.
 *  - not blocked                      -> ok:true
 *  - blocked, tier has no allowance   -> ok:false, plan_required (cap 0: free)
 *  - blocked, monthly window used up  -> ok:false, monthly_limit (reset = next UTC month; flat_strict when strict flag ON)
 *  - blocked, daily window used up    -> ok:false, daily_limit  (reset = daily)
 *  - blocked, only weekly used up     -> ok:false, weekly_limit (reset = weekly)
 * Daily wins over weekly, as the browser gate's `isDaily = q.flags.dailyAt` does.
 */
export function buildQuotaClaimFromStatus(q: BuildQuotaInput): BuildQuotaClaim {
  const tier = q.tier
  const strict = isBuildQuotaStrictEnabled()
  if (!strict) {
    if (!isBuildBlockedByQuota(q, { strict: false })) {
      return { v: BQ_CLAIM_VERSION, ok: true, r: null, tier, reset: null }
    }
    if (q.caps.monthlyCents <= 0) {
      return { v: BQ_CLAIM_VERSION, ok: false, r: 'plan_required', tier, reset: null }
    }
    if (q.flags.dailyAt) {
      return { v: BQ_CLAIM_VERSION, ok: false, r: 'daily_limit', tier, reset: q.resetAt.daily }
    }
    return { v: BQ_CLAIM_VERSION, ok: false, r: 'weekly_limit', tier, reset: q.resetAt.weekly }
  }
  if (!isBuildBlockedByQuota(q, { strict: true })) {
    return { v: BQ_CLAIM_VERSION, ok: true, r: null, tier, reset: null }
  }
  if (q.caps.monthlyCents <= 0) {
    return { v: BQ_CLAIM_VERSION, ok: false, r: 'plan_required', tier, reset: null }
  }
  if (q.flags.monthlyAt || (typeof q.resetAt?.monthly === 'string' && !q.flags.dailyAt && !q.flags.weeklyAt)) {
    return { v: BQ_CLAIM_VERSION, ok: false, r: 'monthly_limit', tier, reset: q.resetAt.monthly ?? null }
  }
  if (
    q.flags.dailyAt ||
    (q.spent && typeof q.caps.dailyCents === 'number' && q.spent.dailyCents + 1 > q.caps.dailyCents)
  ) {
    return { v: BQ_CLAIM_VERSION, ok: false, r: 'daily_limit', tier, reset: q.resetAt.daily }
  }
  if (
    q.flags.weeklyAt ||
    (q.spent && typeof q.caps.weeklyCents === 'number' && q.spent.weeklyCents + 1 > q.caps.weeklyCents)
  ) {
    return { v: BQ_CLAIM_VERSION, ok: false, r: 'weekly_limit', tier, reset: q.resetAt.weekly }
  }
  return { v: BQ_CLAIM_VERSION, ok: false, r: 'monthly_limit', tier, reset: q.resetAt.monthly ?? null }
}

/** The lookup failed (database error or timeout): Director decides whether to retry. */
export function unverifiedBuildQuotaClaim(tier: string | null): BuildQuotaClaim {
  return { v: BQ_CLAIM_VERSION, ok: null, r: 'unverified', tier, reset: null }
}
