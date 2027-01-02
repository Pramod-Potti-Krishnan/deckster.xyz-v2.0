// FRONTEND-1 (L-BILLING F5 = S-3 quota and refusal UX, plus a Usage page; 4 Nov). Flag NEXT_PUBLIC_STUDIO_USAGE_PAGE (the string "true", default off, build-time).
// Pure: the flag, the credits view and the refusal words. Credits only: 1 credit = $0.01 of billed value (L-BILLING §0), so a cents figure from
// /api/usage/quota or the wallet IS a credit count. Never shows tokens, provider cost, margin or model ids. Prices are read from PRICING_TIERS only.
import { PRICING_TIERS } from "@/lib/marketing/homepage-v2-pricing"

export const STUDIO_USAGE_PAGE_FLAG = "NEXT_PUBLIC_STUDIO_USAGE_PAGE"
/** PK ruling 4 Nov: the quota/refusal screens (QuotaRefusal, the Builder overlay, the hook lines, the precheck) have their own flag. */
export const STUDIO_QUOTA_SCREENS_FLAG = "NEXT_PUBLIC_STUDIO_QUOTA_SCREENS"
export const STUDIO_BUILD_QUOTA_STRICT_CLIENT_FLAG = "NEXT_PUBLIC_STUDIO_BUILD_QUOTA_STRICT_ENABLED"
export const STUDIO_SERVER_TURN_RECEIPTS_CLIENT_FLAG = "NEXT_PUBLIC_STUDIO_SERVER_TURN_RECEIPTS_ENABLED"
export const STUDIO_INVITE_ONLY_ACCESS_FLAG = "NEXT_PUBLIC_STUDIO_INVITE_ONLY_ACCESS_ENABLED"
export const USAGE_UNAVAILABLE_SENTENCE = "We could not read your usage just now."
const WIDE_RECEIPT_MESSAGE_ID_RE = /^msg_[0-9a-f]{32}$/

/** On only for the exact string "true". */
export function isStudioUsagePageOn(value: unknown = (() => { try { return typeof process !== "undefined" ? process.env.NEXT_PUBLIC_STUDIO_USAGE_PAGE : undefined } catch { return undefined } })()): boolean {
  return value === "true"
}

/** Quota/refusal screens: on only for the exact string "true". */
export function isStudioQuotaScreensOn(value: unknown = (() => { try { return typeof process !== "undefined" ? process.env.NEXT_PUBLIC_STUDIO_QUOTA_SCREENS : undefined } catch { return undefined } })()): boolean {
  return value === "true"
}

/** Piece 051 strict precheck & monthly quota enforcement (client): on only for the exact string "true". */
export function isStudioBuildQuotaStrictOn(value: unknown = (() => { try { return typeof process !== "undefined" ? process.env.NEXT_PUBLIC_STUDIO_BUILD_QUOTA_STRICT_ENABLED : undefined } catch { return undefined } })()): boolean {
  return value === "true"
}

/** Piece 051 server turn receipts (client): on only for the exact string "true". */
export function isStudioServerTurnReceiptsOn(value: unknown = (() => { try { return typeof process !== "undefined" ? process.env.NEXT_PUBLIC_STUDIO_SERVER_TURN_RECEIPTS_ENABLED : undefined } catch { return undefined } })()): boolean {
  return value === "true"
}

/** Piece 077 invite-only access / no-checkout (client & server): on only for the exact string "true". */
export function isStudioInviteOnlyAccessOn(value: unknown = (() => { try { return typeof process !== "undefined" ? process.env.NEXT_PUBLIC_STUDIO_INVITE_ONLY_ACCESS_ENABLED : undefined } catch { return undefined } })()): boolean {
  return value === "true"
}

/** "This period" = the UTC calendar month holding `now` (PK ruling 4 Nov): start inclusive, end exclusive, both UTC. */
export function utcMonthPeriod(now: Date = new Date()): { start: Date; end: Date; label: string } {
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1))
  const fmt = (d: Date) => d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" })
  const last = new Date(end.getTime() - 1)
  return { start, end, label: `${fmt(start)} – ${fmt(last)} (UTC)` }
}

/** Whole credits for display; a positive amount under 1 credit reads "under 1" (spec F5 "under 1 credit" rule). */
export function formatCredits(cents: unknown): string {
  const n = typeof cents === "number" && Number.isFinite(cents) ? Math.max(0, cents) : 0
  if (n > 0 && n < 1) return "under 1"
  return Math.floor(n).toLocaleString("en-US")
}

/** Labelled credit count using formatCredits (1 credit = $0.01). */
export function formatCreditsWithUnit(cents: unknown): string {
  const text = formatCredits(cents)
  return text === "1" || text === "under 1" ? `${text} credit` : `${text} credits`
}

/** Format an enforced-period ISO reset timestamp in UTC (never shifts across local timezones). */
export function formatEnforcedReset(resetAtIso: unknown, now: Date = new Date()): string {
  if (typeof resetAtIso !== "string" || !resetAtIso.trim()) return ""
  const at = new Date(resetAtIso)
  const ms = at.getTime() - now.getTime()
  if (!Number.isFinite(ms)) return ""
  if (ms <= 0) return "Resets now"
  const hours = Math.floor(ms / 3_600_000)
  if (hours < 1) return "Resets in under 1h"
  if (hours < 24) return `Resets in ${hours}h`
  const dateLabel = at.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })
  return `Resets ${dateLabel} (UTC)`
}

export interface UsageQuotaInput {
  tier?: string
  tierLabel?: string
  caps?: { monthlyCents?: number }
  spent?: { monthlyCents?: number }
}

export interface SpendableQuotaInput {
  tier?: string
  tierLabel?: string
  caps?: { monthlyCents?: unknown; weeklyCents?: unknown; dailyCents?: unknown } | null
  spent?: { monthlyCents?: unknown; weeklyCents?: unknown; dailyCents?: unknown } | null
  remainingPct?: { monthly?: unknown; weekly?: unknown; daily?: unknown } | null
  flags?: {
    dailyNear?: unknown
    dailyAt?: unknown
    weeklyNear?: unknown
    weeklyAt?: unknown
    monthlyNear?: unknown
    monthlyAt?: unknown
  } | null
  walletBalanceCents?: unknown
  resetAt?: { daily?: unknown; weekly?: unknown; monthly?: unknown } | null
}

export type EnforcedQuotaPeriod = "monthly" | "weekly" | "daily" | "none"

export type QuotaRefusalReason =
  | "plan_required"
  | "monthly_limit"
  | "weekly_limit"
  | "daily_limit"
  | "wallet_capped"
  | "image_cap_reached"
  | "missing_turn_receipt"
  | null

export interface SpendableCreditsView {
  tier: string
  planLabel: string
  enforcedPeriod: EnforcedQuotaPeriod
  hasAllowanceCap: boolean
  allowanceCapCents: number
  allowanceUsedCents: number
  allowanceRemainingCents: number
  allowanceRemainingFraction: number | null
  allowanceUsedFraction: number | null
  walletCents: number
  allowanceCapText: string
  allowanceUsedText: string
  allowanceRemainingText: string
  walletText: string
  resetAtIso: string | null
  resetLabel: string
  blocked: boolean
  runningOnWallet: boolean
  nearLimit: boolean
  refusalReason: QuotaRefusalReason
  refusalKind: RefusalKind | null
  state: "ok" | "low" | "exhausted"
}

function positiveFinite(v: unknown): number {
  return typeof v === "number" && Number.isFinite(v) && v > 0 ? v : 0
}

function normalizeExplicitRefusal(code: unknown): QuotaRefusalReason {
  switch (code) {
    case "plan_required":
    case "PLAN_REQUIRED":
    case "model_not_in_plan":
    case "feature_not_in_plan":
      return "plan_required"
    case "monthly_limit":
    case "credits_exhausted":
    case "QUOTA_EXCEEDED":
      return "monthly_limit"
    case "weekly_limit":
      return "weekly_limit"
    case "daily_limit":
      return "daily_limit"
    case "wallet_capped":
      return "wallet_capped"
    case "image_cap_reached":
      return "image_cap_reached"
    case "missing_turn_receipt":
      return "missing_turn_receipt"
    default:
      return null
  }
}

function reasonToRefusalKind(reason: QuotaRefusalReason): RefusalKind | null {
  switch (reason) {
    case "plan_required":
      return "plan_required"
    case "wallet_capped":
      return "wallet_capped"
    case "image_cap_reached":
      return "image_cap_reached"
    case "monthly_limit":
    case "weekly_limit":
    case "daily_limit":
      return "credits_exhausted"
    default:
      return null
  }
}

/**
 * Piece 076 single-source-of-truth view over GET /api/usage/quota.
 * Keeps period allowance and wallet strictly separate, hides allowance when cap is 0,
 * formats all cents via formatCredits, uses the enforced period reset only, and matches
 * admission without ever inferring permission by adding two balances.
 */
export function spendableCreditsView(
  quota: SpendableQuotaInput | null | undefined,
  options?: { now?: Date; refusalCode?: unknown; missingReceipt?: boolean },
): SpendableCreditsView | null {
  if (!quota || typeof quota !== "object") return null
  const hasCapsObject = Boolean(quota.caps && typeof quota.caps === "object")
  const hasWalletField = typeof quota.walletBalanceCents === "number" && Number.isFinite(quota.walletBalanceCents)
  if (!hasCapsObject && !hasWalletField) return null

  const now = options?.now ?? new Date()
  const tier = typeof quota.tier === "string" && quota.tier.trim() ? quota.tier.trim() : "free"
  const planLabel = typeof quota.tierLabel === "string" && quota.tierLabel.trim() ? quota.tierLabel.trim() : "Free"
  const walletCents = positiveFinite(quota.walletBalanceCents)
  const hasWallet = walletCents > 0
  const monthlyCap = positiveFinite(quota.caps?.monthlyCents)
  const monthlySpent = positiveFinite(quota.spent?.monthlyCents)
  const missingReceipt = options?.missingReceipt === true
  const explicitReason = normalizeExplicitRefusal(options?.refusalCode)

  if (monthlyCap <= 0) {
    const blocked = !hasWallet || missingReceipt
    const refusalReason: QuotaRefusalReason = missingReceipt
      ? "missing_turn_receipt"
      : explicitReason ?? (blocked ? "plan_required" : null)
    const kind = reasonToRefusalKind(refusalReason)
    return {
      tier,
      planLabel,
      enforcedPeriod: "none",
      hasAllowanceCap: false,
      allowanceCapCents: 0,
      allowanceUsedCents: 0,
      allowanceRemainingCents: 0,
      allowanceRemainingFraction: null,
      allowanceUsedFraction: null,
      walletCents,
      allowanceCapText: formatCredits(0),
      allowanceUsedText: formatCredits(0),
      allowanceRemainingText: formatCredits(0),
      walletText: formatCredits(walletCents),
      resetAtIso: null,
      resetLabel: "",
      blocked,
      runningOnWallet: !blocked && hasWallet,
      nearLimit: false,
      refusalReason,
      refusalKind: kind,
      state: blocked ? "exhausted" : "ok",
    }
  }

  const isMonthlyStrict =
    typeof quota.flags?.monthlyAt === "boolean" || typeof quota.resetAt?.monthly === "string"
  const dailyBlocked = !isMonthlyStrict && quota.flags?.dailyAt === true
  const weeklyBlocked = !isMonthlyStrict && !dailyBlocked && quota.flags?.weeklyAt === true
  const dailyNear = !isMonthlyStrict && !dailyBlocked && !weeklyBlocked && quota.flags?.dailyNear === true
  const weeklyNear = !isMonthlyStrict && !dailyBlocked && !weeklyBlocked && !dailyNear && quota.flags?.weeklyNear === true

  let enforcedPeriod: EnforcedQuotaPeriod = "monthly"
  let capCents = monthlyCap
  let spentCents = Math.min(monthlySpent, capCents)
  let resetAtIso: string | null =
    typeof quota.resetAt?.monthly === "string" && quota.resetAt.monthly.trim()
      ? quota.resetAt.monthly
      : utcMonthPeriod(now).end.toISOString()
  let planFits = quota.flags?.monthlyAt !== true && monthlySpent + 1 <= monthlyCap

  if (dailyBlocked) {
    enforcedPeriod = "daily"
    capCents = positiveFinite(quota.caps?.dailyCents) || monthlyCap
    spentCents = Math.min(positiveFinite(quota.spent?.dailyCents), capCents)
    resetAtIso = typeof quota.resetAt?.daily === "string" && quota.resetAt.daily.trim() ? quota.resetAt.daily : null
    planFits = false
  } else if (weeklyBlocked) {
    enforcedPeriod = "weekly"
    capCents = positiveFinite(quota.caps?.weeklyCents) || monthlyCap
    spentCents = Math.min(positiveFinite(quota.spent?.weeklyCents), capCents)
    resetAtIso = typeof quota.resetAt?.weekly === "string" && quota.resetAt.weekly.trim() ? quota.resetAt.weekly : null
    planFits = false
  }

  const remainingCents = Math.max(0, capCents - spentCents)
  const usedFraction = capCents > 0 ? Math.min(1, spentCents / capCents) : 0
  const remainingFraction = capCents > 0 ? Math.max(0, Math.min(1, remainingCents / capCents)) : 0
  const blocked = (!planFits && !hasWallet) || missingReceipt
  const runningOnWallet = !missingReceipt && !planFits && hasWallet
  const nearLimit =
    !blocked &&
    !runningOnWallet &&
    (quota.flags?.monthlyNear === true || dailyNear || weeklyNear || (capCents > 0 && remainingCents / capCents < 0.2))

  const refusalReason: QuotaRefusalReason = missingReceipt
    ? "missing_turn_receipt"
    : explicitReason ??
      (blocked
        ? enforcedPeriod === "daily"
          ? "daily_limit"
          : enforcedPeriod === "weekly"
            ? "weekly_limit"
            : "monthly_limit"
        : null)
  const kind = reasonToRefusalKind(refusalReason)
  const resetLabel = formatEnforcedReset(resetAtIso, now)

  return {
    tier,
    planLabel,
    enforcedPeriod,
    hasAllowanceCap: true,
    allowanceCapCents: capCents,
    allowanceUsedCents: spentCents,
    allowanceRemainingCents: remainingCents,
    allowanceRemainingFraction: remainingFraction,
    allowanceUsedFraction: usedFraction,
    walletCents,
    allowanceCapText: formatCredits(capCents),
    allowanceUsedText: formatCredits(spentCents),
    allowanceRemainingText: formatCredits(remainingCents),
    walletText: formatCredits(walletCents),
    resetAtIso,
    resetLabel,
    blocked,
    runningOnWallet,
    nearLimit,
    refusalReason,
    refusalKind: kind,
    state: blocked ? "exhausted" : nearLimit ? "low" : "ok",
  }
}

/** Short single-line refusal banner text derived from the actual admission refusal reason. */
export function spendableRefusalHeadline(view: SpendableCreditsView): string {
  switch (view.refusalReason) {
    case "missing_turn_receipt":
      return "Usage unavailable"
    case "plan_required":
      return refusalCopy("plan_required", view.tier).title
    case "wallet_capped":
      return refusalCopy("wallet_capped", view.tier).title
    case "image_cap_reached":
      return refusalCopy("image_cap_reached", view.tier).title
    case "monthly_limit":
      return view.resetLabel ? `Monthly limit reached — ${view.resetLabel}` : "Monthly limit reached"
    case "weekly_limit":
      return view.resetLabel ? `Weekly limit reached — ${view.resetLabel}` : "Weekly limit reached"
    case "daily_limit":
      return view.resetLabel ? `Daily limit reached — ${view.resetLabel}` : "Daily limit reached"
    default:
      return refusalCopy("credits_exhausted", view.tier).title
  }
}

export interface UsageView {
  planLabel: string
  planCredits: number
  usedCredits: number
  leftCredits: number
  topUpCredits: number
  usedFraction: number
  state: "ok" | "low" | "exhausted"
}

/** The Usage page's numbers: plan credits used and left this period, plus the top-up balance (the wallet). Nothing else is read. */
export function usageView(quota: UsageQuotaInput | null | undefined, walletBalanceCents: unknown): UsageView {
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : 0)
  const planCredits = num(quota?.caps?.monthlyCents)
  const usedCredits = Math.min(num(quota?.spent?.monthlyCents), planCredits || Infinity)
  const leftCredits = Math.max(0, planCredits - usedCredits)
  const topUpCredits = num(walletBalanceCents)
  const usedFraction = planCredits > 0 ? Math.min(1, usedCredits / planCredits) : 1
  if (isStudioUsagePageOn()) {
    const planFits = planCredits > 0 && usedCredits + 1 <= planCredits
    const hasWallet = topUpCredits > 0
    const state = !planFits && !hasWallet ? "exhausted" : planCredits > 0 && leftCredits / planCredits < 0.2 ? "low" : "ok"
    return { planLabel: quota?.tierLabel || "Free", planCredits, usedCredits, leftCredits, topUpCredits, usedFraction, state }
  }
  const total = leftCredits + topUpCredits
  const state = total < 1 ? "exhausted" : planCredits > 0 && leftCredits / planCredits < 0.2 ? "low" : "ok"
  return { planLabel: quota?.tierLabel || "Free", planCredits, usedCredits, leftCredits, topUpCredits, usedFraction, state }
}

export type RefusalKind = "credits_exhausted" | "image_cap_reached" | "plan_required" | "wallet_capped" | "usage_unavailable"

export interface RefusalCopy {
  title: string
  body: string
  primary: { label: string; href: string }
  secondary?: { label: string; href: string }
}

/** The cheapest plan above the current tier, from PRICING_TIERS (name + price only). */
export function nextPlanUp(tier: unknown): { name: string; price: string } | null {
  if (isStudioInviteOnlyAccessOn()) return null
  const order = ["free", "starter", "pro", "premium"]
  const at = order.indexOf(typeof tier === "string" ? tier : "free")
  for (const id of order.slice(Math.max(0, at) + 1)) {
    const plan = PRICING_TIERS.find(t => t.id === id)
    if (plan) return { name: plan.name, price: plan.price }
  }
  return null
}

/** Map a refusal code (router 402/403 or Director QUOTA_EXCEEDED / PLAN_REQUIRED) to a kind. Unknown codes are null: not a billing refusal. */
export function refusalKind(code: unknown): RefusalKind | null {
  switch (code) {
    case "credits_exhausted": case "QUOTA_EXCEEDED": return "credits_exhausted"
    case "image_cap_reached": return "image_cap_reached"
    case "model_not_in_plan": case "feature_not_in_plan": case "PLAN_REQUIRED": return "plan_required"
    case "wallet_capped": return "wallet_capped"
    case "missing_turn_receipt": case "usage_unavailable":
      return isStudioBuildQuotaStrictOn() || isStudioServerTurnReceiptsOn() ? "usage_unavailable" : null
    default: return null
  }
}

/** Plain words and one clear next step. No cost, tokens or model names. */
export function refusalCopy(kind: RefusalKind, tier?: unknown): RefusalCopy {
  if (isStudioInviteOnlyAccessOn()) {
    const primary = { label: "View usage", href: "/usage" }
    const secondary = { label: "Contact support", href: "/help" }
    switch (kind) {
      case "credits_exhausted":
        return { title: "You're out of credits", body: "You've used all the credits on your plan this period. A build already running will finish.", primary, secondary }
      case "image_cap_reached":
        return { title: "You've reached your image limit", body: "Your plan's images for this period are used up. Text and charts still work.", primary, secondary }
      case "plan_required":
        return { title: "This needs a higher plan", body: "This feature isn't included in your current plan.", primary, secondary }
      case "wallet_capped":
        return { title: "Not enough credits to start", body: "You don't have enough credits left to start this.", primary, secondary }
      case "usage_unavailable":
        return { title: "Usage unavailable", body: USAGE_UNAVAILABLE_SENTENCE, primary, secondary }
    }
  }
  const up = nextPlanUp(tier)
  const upgrade = up ? { label: `Upgrade to ${up.name} (${up.price}/month)`, href: "/billing" } : null
  const topUp = { label: "Top up credits", href: "/billing#top-up" }
  switch (kind) {
    case "credits_exhausted":
      return { title: "You're out of credits", body: "You've used all the credits on your plan this period. Top up to keep going now, or upgrade for more credits every month. A build already running will finish.", primary: topUp, ...(upgrade ? { secondary: upgrade } : {}) }
    case "image_cap_reached":
      return { title: "You've reached your image limit", body: "Your plan's images for this period are used up. Upgrade for a higher image limit. Text and charts still work.", primary: upgrade ?? topUp }
    case "plan_required":
      return { title: "This needs a higher plan", body: "This feature isn't included in your current plan. Upgrade to use it.", primary: upgrade ?? { label: "See plans", href: "/billing" } }
    case "wallet_capped":
      return { title: "Not enough credits to start", body: "You don't have enough credits left to start this. Top up to keep going now, or upgrade for more credits every month.", primary: topUp, ...(upgrade ? { secondary: upgrade } : {}) }
    case "usage_unavailable":
      return { title: "Usage unavailable", body: USAGE_UNAVAILABLE_SENTENCE, primary: { label: "See plans", href: "/billing" } }
  }
}

/** The window event the Builder's refusal overlay listens for. */
export const QUOTA_REFUSAL_EVENT = "studio-quota-refusal"

/** Flag on and a billing refusal code: tell the Builder (a window event; nothing else). Returns whether it announced. */
export function announceQuotaRefusal(code: unknown): boolean {
  if (!isStudioQuotaScreensOn()) {
    if ((!isStudioBuildQuotaStrictOn() && !isStudioServerTurnReceiptsOn() && !isStudioInviteOnlyAccessOn()) || !refusalKind(code) || typeof window === "undefined") return false
    window.dispatchEvent(new CustomEvent(QUOTA_REFUSAL_EVENT, { detail: { code } }))
    return true
  }
  if (!refusalKind(code) || typeof window === "undefined") return false
  window.dispatchEvent(new CustomEvent(QUOTA_REFUSAL_EVENT, { detail: { code } }))
  return true
}

/** Pure: a precheck response status/body is allowed unless it is a billing refusal. 404 (F4 not deployed) and any other failure count as allowed. */
export function precheckAllows(status: number, body: unknown): { ok: boolean; code?: string } {
  if (status === 402 || status === 403) {
    const code = body && typeof body === "object" ? (body as { code?: unknown }).code : undefined
    if (typeof code === "string" && refusalKind(code)) return { ok: false, code }
  }
  return { ok: true }
}

/** Pure (Piece 051 strict mode): requires HTTP 200 with checked === true and ok === true; fails closed otherwise. */
export function strictPrecheckAllows(status: number, body: unknown): { ok: boolean; code?: string } {
  if (status === 200 && body && typeof body === "object") {
    const rec = body as { checked?: unknown; ok?: unknown }
    if (rec.checked === true && rec.ok === true) return { ok: true }
  }
  const code = body && typeof body === "object" ? (body as { code?: unknown }).code : undefined
  return typeof code === "string" && code ? { ok: false, code } : { ok: false }
}

/** Before a send: POST /api/wallet/precheck (legacy) or uncached GET requiring 200 + checked + ok (Piece 051 strict/receipts). */
export async function walletPrecheckAllows(
  fetcher: typeof fetch = fetch,
  options?: { receiptMessageId?: string | null; signal?: AbortSignal | null },
): Promise<boolean> {
  if (isStudioBuildQuotaStrictOn() || isStudioServerTurnReceiptsOn()) {
    const signal = options?.signal ?? null
    if (signal?.aborted) return false
    const abortCleanup: { run: (() => void) | null } = { run: null }
    const raceWithAbort = <T,>(promise: Promise<T>): Promise<T> => {
      if (!signal) return promise
      if (signal.aborted) return Promise.reject(new Error("aborted"))
      return new Promise<T>((resolve, reject) => {
        const onAbort = () => reject(new Error("aborted"))
        signal.addEventListener("abort", onAbort, { once: true })
        abortCleanup.run = () => {
          signal.removeEventListener("abort", onAbort)
          abortCleanup.run = null
        }
        promise.then(
          value => {
            signal.removeEventListener("abort", onAbort)
            abortCleanup.run = null
            resolve(value)
          },
          err => {
            signal.removeEventListener("abort", onAbort)
            abortCleanup.run = null
            reject(err)
          },
        )
      })
    }
    try {
      const rawId = typeof options?.receiptMessageId === "string" ? options.receiptMessageId.trim() : ""
      const receiptId = WIDE_RECEIPT_MESSAGE_ID_RE.test(rawId) ? rawId : null
      const url = receiptId
        ? `/api/wallet/precheck?messageId=${encodeURIComponent(receiptId)}`
        : "/api/wallet/precheck"
      const res = await raceWithAbort(
        fetcher(url, { method: "GET", cache: "no-store", ...(signal ? { signal } : {}) }),
      )
      if (signal?.aborted) return false
      const body = await raceWithAbort(res.json()).catch(() => null)
      if (signal?.aborted) return false
      const verdict = strictPrecheckAllows(res.status, body)
      if (!verdict.ok) {
        const announceCode = verdict.code && refusalKind(verdict.code) ? verdict.code : "usage_unavailable"
        announceQuotaRefusal(announceCode)
        return false
      }
      return true
    } catch {
      if (!signal?.aborted) {
        announceQuotaRefusal("usage_unavailable")
      }
      return false
    } finally {
      abortCleanup.run?.()
    }
  }
  if (!isStudioQuotaScreensOn()) return true
  try {
    const res = await fetcher("/api/wallet/precheck", { method: "POST" })
    const body = res.status === 402 || res.status === 403 ? await res.json().catch(() => null) : null
    const verdict = precheckAllows(res.status, body)
    if (!verdict.ok) announceQuotaRefusal(verdict.code)
    return verdict.ok
  } catch {
    return true
  }
}
