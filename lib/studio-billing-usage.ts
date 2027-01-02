// FRONTEND-1 (L-BILLING F5 = S-3 quota and refusal UX, plus a Usage page; 4 Nov). Flag NEXT_PUBLIC_STUDIO_USAGE_PAGE (the string "true", default off, build-time).
// Pure: the flag, the credits view and the refusal words. Credits only: 1 credit = $0.01 of billed value (L-BILLING §0), so a cents figure from
// /api/usage/quota or the wallet IS a credit count. Never shows tokens, provider cost, margin or model ids. Prices are read from PRICING_TIERS only.
import { PRICING_TIERS } from "@/lib/marketing/homepage-v2-pricing"

export const STUDIO_USAGE_PAGE_FLAG = "NEXT_PUBLIC_STUDIO_USAGE_PAGE"
/** PK ruling 4 Nov: the quota/refusal screens (QuotaRefusal, the Builder overlay, the hook lines, the precheck) have their own flag. */
export const STUDIO_QUOTA_SCREENS_FLAG = "NEXT_PUBLIC_STUDIO_QUOTA_SCREENS"
export const STUDIO_BUILD_QUOTA_STRICT_CLIENT_FLAG = "NEXT_PUBLIC_STUDIO_BUILD_QUOTA_STRICT_ENABLED"
export const STUDIO_SERVER_TURN_RECEIPTS_CLIENT_FLAG = "NEXT_PUBLIC_STUDIO_SERVER_TURN_RECEIPTS_ENABLED"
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

export interface UsageQuotaInput {
  tier?: string
  tierLabel?: string
  caps?: { monthlyCents?: number }
  spent?: { monthlyCents?: number }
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
    if ((!isStudioBuildQuotaStrictOn() && !isStudioServerTurnReceiptsOn()) || !refusalKind(code) || typeof window === "undefined") return false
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

/** Before a send: POST /api/wallet/precheck (legacy) or uncached GET requiring 200 + checked + ok (Piece 051 strict). */
export async function walletPrecheckAllows(
  fetcher: typeof fetch = fetch,
  options?: { receiptMessageId?: string | null },
): Promise<boolean> {
  if (isStudioBuildQuotaStrictOn() || isStudioServerTurnReceiptsOn()) {
    const strictOn = isStudioBuildQuotaStrictOn()
    try {
      const rawId = typeof options?.receiptMessageId === "string" ? options.receiptMessageId.trim() : ""
      const receiptId = WIDE_RECEIPT_MESSAGE_ID_RE.test(rawId) ? rawId : null
      const url = receiptId
        ? `/api/wallet/precheck?messageId=${encodeURIComponent(receiptId)}`
        : "/api/wallet/precheck"
      const res = await fetcher(url, { method: "GET", cache: "no-store" })
      const body = await res.json().catch(() => null)
      const verdict = strictOn
        ? strictPrecheckAllows(res.status, body)
        : (res.status === 409 && body && typeof body === "object" && (body as { code?: unknown }).code === "missing_turn_receipt"
            ? { ok: false, code: "missing_turn_receipt" }
            : precheckAllows(res.status, body))
      if (!verdict.ok) {
        const announceCode = verdict.code && refusalKind(verdict.code) ? verdict.code : "usage_unavailable"
        announceQuotaRefusal(announceCode)
        return false
      }
      return true
    } catch {
      if (strictOn) {
        announceQuotaRefusal("usage_unavailable")
        return false
      }
      return true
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
