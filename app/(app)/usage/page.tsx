"use client"
// FRONTEND-1 (L-BILLING F5 + Usage page) & Piece 076 (one spendable balance in credits).
// Off (NEXT_PUBLIC_STUDIO_USAGE_PAGE not "true"): 404, as before this change.
// Reads ONLY Studio GET /api/usage/quota (the exact same source of truth as admission). No separate wallet call, no Router card, no Stripe call. Credits only.
import { useCallback, useEffect, useRef, useState } from "react"
import { notFound } from "next/navigation"
import Link from "next/link"
import {
  formatCreditsWithUnit,
  isStudioInviteOnlyAccessOn,
  isStudioQuotaScreensOn,
  isStudioUsagePageOn,
  refusalCopy,
  spendableCreditsView,
  utcMonthPeriod,
  type SpendableCreditsView,
  type SpendableQuotaInput,
} from "@/lib/studio-billing-usage"

export default function UsagePage() {
  if (!isStudioUsagePageOn()) notFound()
  return <UsageBody />
}

function UsageBody() {
  const [view, setView] = useState<SpendableCreditsView | null>(null)
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const mountedRef = useRef(true)

  const loadQuota = useCallback(async () => {
    setLoading(true)
    setFailed(false)
    try {
      const res = await fetch("/api/usage/quota", { cache: "no-store" })
      if (!mountedRef.current) return
      if (!res.ok) {
        setView(null)
        setFailed(true)
        setLoading(false)
        return
      }
      const quota = (await res.json()) as SpendableQuotaInput | null
      if (!mountedRef.current) return
      const next = spendableCreditsView(quota)
      if (!next) {
        setView(null)
        setFailed(true)
        setLoading(false)
        return
      }
      setView(next)
      setFailed(false)
      setLoading(false)
    } catch {
      if (!mountedRef.current) return
      setView(null)
      setFailed(true)
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    mountedRef.current = true
    void loadQuota()
    return () => {
      mountedRef.current = false
    }
  }, [loadQuota])

  if (failed) {
    return (
      <main className="mx-auto max-w-2xl p-6" data-testid="usage-unavailable">
        <h1 className="text-2xl font-semibold">Usage</h1>
        <p className="mt-4 text-sm font-medium">Usage unavailable</p>
        <button
          type="button"
          data-testid="usage-retry"
          onClick={() => void loadQuota()}
          className="mt-3 rounded-md border px-3 py-1.5 text-sm font-medium hover:bg-accent"
        >
          Retry
        </button>
      </main>
    )
  }

  if (loading || !view) {
    return (
      <main className="mx-auto max-w-2xl p-6">
        <h1 className="text-2xl font-semibold">Usage</h1>
        <p className="mt-4 text-sm text-muted-foreground">Loading…</p>
      </main>
    )
  }

  const inviteOnly = isStudioInviteOnlyAccessOn()
  const out = isStudioQuotaScreensOn() && view.blocked && view.refusalKind ? refusalCopy(view.refusalKind, view.tier) : null
  const refusalOut = out ?? (inviteOnly && view.blocked && view.refusalKind ? refusalCopy(view.refusalKind, view.tier) : null)
  const usedPct = Math.round((view.allowanceUsedFraction ?? 0) * 100)

  return (
    <main className="mx-auto max-w-2xl p-6" data-testid="studio-usage-page">
      <h1 className="text-2xl font-semibold">Usage</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        {view.planLabel} plan
        {view.hasAllowanceCap ? (
          <>
            {" "}
            · this period: <span data-testid="usage-period">{utcMonthPeriod().label}</span>
          </>
        ) : null}
      </p>
      <section className="mt-6 rounded-lg border p-5">
        {view.hasAllowanceCap ? (
          <>
            <div className="flex justify-between text-sm">
              <span>Plan credits used</span>
              <span data-testid="usage-used">
                {view.allowanceUsedText} of {view.allowanceCapText}
              </span>
            </div>
            <div
              className="mt-2 h-2 rounded bg-muted"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={usedPct}
            >
              <div className="h-2 rounded bg-primary" style={{ width: `${usedPct}%` }} />
            </div>
            <div className="mt-4 flex justify-between text-sm">
              <span>Plan credits left</span>
              <span data-testid="usage-left">{formatCreditsWithUnit(view.allowanceRemainingCents)}</span>
            </div>
            {view.resetLabel ? (
              <p className="mt-1 text-xs text-muted-foreground" data-testid="usage-reset">
                {view.resetLabel}
              </p>
            ) : null}
          </>
        ) : null}
        <div className={view.hasAllowanceCap ? "mt-2 flex justify-between text-sm" : "flex justify-between text-sm"}>
          <span>Top-up credits (never expire)</span>
          <span data-testid="usage-topup">{formatCreditsWithUnit(view.walletCents)}</span>
        </div>
      </section>
      {refusalOut ? (
        <section className="mt-6 rounded-lg border p-5" data-testid="quota-refusal" data-refusal-reason={view.refusalReason ?? undefined}>
          <h2 className="font-semibold">{refusalOut.title}</h2>
          <p className="mt-2 text-sm text-muted-foreground">{refusalOut.body}</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link href={refusalOut.primary.href} className="rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground">
              {refusalOut.primary.label}
            </Link>
            {refusalOut.secondary && (
              <Link href={refusalOut.secondary.href} className="rounded-md border px-3 py-2 text-sm font-medium">
                {refusalOut.secondary.label}
              </Link>
            )}
          </div>
        </section>
      ) : isStudioQuotaScreensOn() && view.runningOnWallet && view.hasAllowanceCap ? (
        <p className="mt-4 text-sm text-muted-foreground" data-testid="usage-running-on-wallet">
          Using top-up credits{view.resetLabel ? ` · ${view.resetLabel}` : ""}.
        </p>
      ) : (isStudioQuotaScreensOn() || inviteOnly) && view.state === "low" ? (
        inviteOnly ? (
          <p className="mt-4 text-sm">
            You&apos;re running low on plan credits. <Link href="/help" className="underline">Contact support</Link>.
          </p>
        ) : (
          <p className="mt-4 text-sm">
            You&apos;re running low on plan credits. <Link href="/billing#top-up" className="underline">Top up</Link> or{" "}
            <Link href="/billing" className="underline">upgrade</Link>.
          </p>
        )
      ) : null}
    </main>
  )
}
