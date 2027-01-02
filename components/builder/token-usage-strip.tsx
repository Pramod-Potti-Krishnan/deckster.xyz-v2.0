"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { Coins, AlertTriangle, Plus } from "lucide-react"
import type { TokenUsagePayload } from "@/hooks/use-deckster-websocket-v2"
import type { QuotaState } from "@/hooks/use-quota"
import {
  formatCreditsWithUnit,
  isStudioUsagePageOn,
  spendableCreditsView,
  spendableRefusalHeadline,
  type SpendableQuotaInput,
} from "@/lib/studio-billing-usage"
import { cn } from "@/lib/utils"
import "@/components/builder/studio-usage-topup.css"

interface TokenUsageStripProps {
  tokenUsage: TokenUsagePayload | null
  quota?: QuotaState
  onTopUp?: () => void
  displayMode?: "all" | "counter" | "warning"
}

const numberFormatter = new Intl.NumberFormat("en-US")

function formatNumber(value: number): string {
  return numberFormatter.format(Math.max(0, Math.round(value || 0)))
}

function formatResetIn(iso: string | undefined): string {
  if (!iso) return ""
  const ms = new Date(iso).getTime() - Date.now()
  if (!Number.isFinite(ms) || ms <= 0) return "soon"
  const totalMinutes = Math.round(ms / 60000)
  const hours = Math.floor(totalMinutes / 60)
  const minutes = totalMinutes % 60
  if (hours >= 24) return `${Math.round(hours / 24)}d`
  if (hours >= 1) return `${hours}h ${minutes}m`
  return `${minutes}m`
}

export function TokenUsageStrip({ tokenUsage, quota, onTopUp, displayMode = "all" }: TokenUsageStripProps) {
  const usagePageOn = isStudioUsagePageOn()
  const studioShell = process.env.NEXT_PUBLIC_STUDIO_V4_SHELL === "true"
  const sessionTotal = tokenUsage?.session?.total_tokens ?? 0
  const turnTotal = tokenUsage?.turn?.total_tokens ?? 0
  const hasUsage = Boolean(tokenUsage)
  const coverage = tokenUsage?.coverage === "full" ? "full" : "partial"
  const coverageLabel = coverage === "full" ? "Final" : "Partial"
  const coverageTitle =
    coverage === "full"
      ? "All reported service tokens are included."
      : "Some services' tokens aren't counted yet, so the true total may be higher."

  const status = quota?.status ?? null
  const flags = status?.flags
  const showWarning = Boolean(flags && (flags.dailyNear || flags.dailyAt || flags.weeklyNear || flags.weeklyAt))
  const isAtLimit = Boolean(flags && (flags.dailyAt || flags.weeklyAt))
  const reserveBalanceCents = status?.walletBalanceCents ?? 0
  const isRunningOnReserve = isAtLimit && reserveBalanceCents > 0
  const isHardLimit = isAtLimit && reserveBalanceCents <= 0
  const limitLabel = flags?.dailyAt ? "Daily" : "Weekly"
  const allowanceLabel = flags?.dailyAt ? "daily" : "weekly"
  const resetIso = flags?.dailyAt ? status?.resetAt.daily : status?.resetAt.weekly

  // Animated session counter
  const [displayTotal, setDisplayTotal] = useState(sessionTotal)
  const [showDelta, setShowDelta] = useState(false)
  const [fetchedQuota, setFetchedQuota] = useState<SpendableQuotaInput | null>(null)
  const [fetchedLoading, setFetchedLoading] = useState(false)
  const [fetchedFailed, setFetchedFailed] = useState(false)
  const animationFrameRef = useRef<number | null>(null)
  const hideDeltaTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const displayTotalRef = useRef(sessionTotal)
  const mountedRef = useRef(true)

  const loadQuotaFallback = useCallback(async () => {
    setFetchedLoading(true)
    setFetchedFailed(false)
    try {
      const res = await fetch("/api/usage/quota", { cache: "no-store" })
      if (!mountedRef.current) return
      if (!res.ok) {
        setFetchedQuota(null)
        setFetchedFailed(true)
        setFetchedLoading(false)
        return
      }
      const data = (await res.json()) as SpendableQuotaInput | null
      if (!mountedRef.current) return
      setFetchedQuota(data)
      setFetchedFailed(!spendableCreditsView(data))
      setFetchedLoading(false)
    } catch {
      if (!mountedRef.current) return
      setFetchedQuota(null)
      setFetchedFailed(true)
      setFetchedLoading(false)
    }
  }, [])

  useEffect(() => {
    mountedRef.current = true
    if (usagePageOn && quota === undefined) {
      void loadQuotaFallback()
    }
    return () => {
      mountedRef.current = false
    }
  }, [usagePageOn, quota, loadQuotaFallback])

  useEffect(() => {
    displayTotalRef.current = displayTotal
  }, [displayTotal])

  useEffect(() => {
    if (animationFrameRef.current !== null) {
      cancelAnimationFrame(animationFrameRef.current)
    }

    const start = displayTotalRef.current
    const end = sessionTotal
    const duration = 700
    const startedAt = performance.now()

    const tick = (now: number) => {
      const progress = Math.min(1, (now - startedAt) / duration)
      const eased = 1 - Math.pow(1 - progress, 3)
      setDisplayTotal(start + (end - start) * eased)

      if (progress < 1) {
        animationFrameRef.current = requestAnimationFrame(tick)
      } else {
        animationFrameRef.current = null
      }
    }

    animationFrameRef.current = requestAnimationFrame(tick)

    return () => {
      if (animationFrameRef.current !== null) {
        cancelAnimationFrame(animationFrameRef.current)
        animationFrameRef.current = null
      }
    }
  }, [sessionTotal])

  useEffect(() => {
    if (!tokenUsage || turnTotal <= 0) return

    setShowDelta(true)
    if (hideDeltaTimeoutRef.current) {
      clearTimeout(hideDeltaTimeoutRef.current)
    }

    hideDeltaTimeoutRef.current = setTimeout(() => {
      setShowDelta(false)
      hideDeltaTimeoutRef.current = null
    }, 4500)

    return () => {
      if (hideDeltaTimeoutRef.current) {
        clearTimeout(hideDeltaTimeoutRef.current)
        hideDeltaTimeoutRef.current = null
      }
    }
  }, [tokenUsage?.action_type, sessionTotal, turnTotal])

  if (usagePageOn) {
    const effectiveStatus = quota !== undefined ? quota.status : fetchedQuota
    const effectiveLoading =
      quota !== undefined ? quota.isLoading : fetchedLoading || (!fetchedQuota && !fetchedFailed)
    const missingReceipt = Boolean(quota?.missingReceipt)
    const creditView = !effectiveLoading && !(quota === undefined && fetchedFailed)
      ? spendableCreditsView(effectiveStatus, { missingReceipt })
      : null
    const isUnavailable = !effectiveLoading && (!creditView || missingReceipt)
    if (effectiveLoading) return null
    const handleRetry = () => {
      if (quota !== undefined) {
        if (missingReceipt && typeof quota.recheckMissingReceipt === "function") {
          void quota.recheckMissingReceipt()
        } else {
          void quota.refetch()
        }
      } else {
        void loadQuotaFallback()
      }
    }

    const showCreditWarning = Boolean(
      creditView && (creditView.blocked || (creditView.runningOnWallet && creditView.hasAllowanceCap) || creditView.nearLimit),
    )

    if (studioShell && displayMode === "warning") {
      if (!isUnavailable && !showCreditWarning) return null
    }

    return (
      <div
        className="border-b border-gray-100 bg-white dark:border-slate-800 dark:bg-slate-900"
        data-studio-token-usage={studioShell ? "true" : undefined}
        data-studio-token-mode={studioShell ? displayMode : undefined}
        data-studio-credits-strip="true"
      >
        {isUnavailable ? (
          <div
            className="flex items-center justify-between gap-2 px-3 py-1.5 text-[11px] font-medium bg-amber-50 text-amber-700 dark:bg-amber-950/30 dark:text-amber-400"
            role="status"
            data-testid="builder-usage-unavailable"
          >
            <div className="flex items-center gap-1.5 min-w-0">
              <AlertTriangle className="h-3 w-3 shrink-0" />
              <span>Usage unavailable</span>
            </div>
            <button
              type="button"
              onClick={handleRetry}
              className="shrink-0 rounded border border-current px-2 py-0.5 text-[10px] font-semibold hover:opacity-80"
            >
              Retry
            </button>
          </div>
        ) : (
          <>
            {(!studioShell || displayMode !== "warning") && creditView && (
              <div
                className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 text-[11px]"
                data-studio-token-counter={studioShell ? "true" : undefined}
              >
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0">
                  <Coins className="h-3 w-3 shrink-0 text-gray-400 dark:text-slate-500" />
                  {creditView.hasAllowanceCap && (
                    <span className="tabular-nums text-gray-600 dark:text-slate-300" data-testid="builder-plan-credits">
                      Plan credits left: {formatCreditsWithUnit(creditView.allowanceRemainingCents)}
                    </span>
                  )}
                  <span className="tabular-nums text-gray-600 dark:text-slate-300" data-testid="builder-wallet-credits">
                    Top-up credits: {formatCreditsWithUnit(creditView.walletCents)}
                  </span>
                </div>
                {creditView.hasAllowanceCap && creditView.resetLabel && (
                  <span className="text-[10px] text-gray-400 dark:text-slate-500" data-testid="builder-credits-reset">
                    {creditView.resetLabel}
                  </span>
                )}
              </div>
            )}

            {showCreditWarning && creditView && (!studioShell || displayMode !== "counter") && (
              <div
                data-studio-token-warning={studioShell ? (creditView.blocked ? "hard" : "near-or-reserve") : undefined}
                data-refusal-reason={creditView.refusalReason ?? undefined}
                role="status"
                className={cn(
                  "flex items-center justify-between gap-2 px-3 py-1.5 text-[11px] font-medium",
                  creditView.blocked
                    ? "bg-red-50 text-red-700 dark:bg-red-950/30 dark:text-red-400"
                    : "bg-amber-50 text-amber-700 dark:bg-amber-950/30 dark:text-amber-400",
                )}
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  <AlertTriangle className="h-3 w-3 shrink-0" />
                  <span className="truncate">
                    {creditView.blocked
                      ? spendableRefusalHeadline(creditView)
                      : creditView.runningOnWallet && creditView.hasAllowanceCap
                        ? `Using top-up credits (${formatCreditsWithUnit(creditView.walletCents)} left)${creditView.resetLabel ? ` — ${creditView.resetLabel}` : ""}`
                        : `Approaching plan limit — ${formatCreditsWithUnit(creditView.allowanceRemainingCents)} left${creditView.resetLabel ? ` (${creditView.resetLabel})` : ""}`}
                  </span>
                </div>
                {onTopUp && !creditView.runningOnWallet && (
                  <button
                    type="button"
                    onClick={onTopUp}
                    className="flex shrink-0 items-center gap-1 rounded-full bg-purple-600 px-2 py-0.5 text-[10px] font-semibold text-white transition-colors hover:bg-purple-700"
                  >
                    <Plus className="h-3 w-3" />
                    Top up
                  </button>
                )}
              </div>
            )}
          </>
        )}
      </div>
    )
  }

  // Preserve hook order even when the native warning-only leaf has nothing to show.
  if (studioShell && displayMode === "warning" && !showWarning) return null

  return (
    <div className="border-b border-gray-100 bg-white dark:border-slate-800 dark:bg-slate-900" data-studio-token-usage={studioShell ? "true" : undefined} data-studio-token-mode={studioShell ? displayMode : undefined}>
      {/* Minimal session counter — always visible */}
      {(!studioShell || displayMode !== "warning") && <div className="flex items-center justify-between px-3 py-1.5" data-studio-token-counter={studioShell ? "true" : undefined}>
        <div className="flex items-center gap-1.5 min-w-0">
          <Coins className="h-3 w-3 shrink-0 text-gray-400 dark:text-slate-500" />
          <span className="text-[11px] tabular-nums font-medium text-gray-500 dark:text-slate-400">
            {formatNumber(displayTotal)}
          </span>
          <span className="text-[10px] text-gray-400 dark:text-slate-500">
            tokens this session
          </span>
          <span
            className={cn(
              "rounded-full border px-1.5 py-0.5 text-[9px] font-medium leading-none",
              coverage === "full"
                ? "border-emerald-100 bg-emerald-50 text-emerald-600 dark:border-emerald-900/70 dark:bg-emerald-950/30 dark:text-emerald-300"
                : "border-amber-100 bg-amber-50 text-amber-600 dark:border-amber-900/70 dark:bg-amber-950/30 dark:text-amber-300"
            )}
            title={coverageTitle}
            aria-label={`Token usage coverage: ${coverageLabel}`}
            aria-description={studioShell ? coverageTitle : undefined}
            data-studio-token-coverage={studioShell ? coverage : undefined}
          >
            {coverageLabel}
          </span>
        </div>

        {/* Delta badge — fades in/out on each turn */}
        {hasUsage && (
          <div
            className={cn(
              "rounded-full border border-purple-100 bg-white px-2 py-0.5 text-[10px] font-semibold tabular-nums text-purple-600 shadow-sm transition-all duration-300 dark:border-purple-900 dark:bg-slate-800 dark:text-purple-300",
              showDelta ? "translate-y-0 opacity-100" : "translate-y-1 opacity-0"
            )}
            aria-hidden={!showDelta}
            data-studio-token-delta={studioShell ? "true" : undefined}
          >
            +{formatNumber(turnTotal)}
          </div>
        )}
      </div>}
      {studioShell && displayMode === "counter" && <p data-studio-token-explanation="true">{coverageTitle}</p>}

      {/* Warning banner — only when near or at a limit */}
      {showWarning && (!studioShell || displayMode !== "counter") && (
        <div
          data-studio-token-warning={studioShell ? isHardLimit ? "hard" : "near-or-reserve" : undefined}
          role={studioShell ? "status" : undefined}
          className={cn(
            "flex items-center justify-between gap-2 px-3 py-1.5 text-[11px] font-medium",
            isHardLimit
              ? "bg-red-50 text-red-700 dark:bg-red-950/30 dark:text-red-400"
              : "bg-amber-50 text-amber-700 dark:bg-amber-950/30 dark:text-amber-400"
          )}
        >
          <div className="flex items-center gap-1.5 min-w-0">
            <AlertTriangle className="h-3 w-3 shrink-0" />
            <span className="truncate">
              {isRunningOnReserve
                ? `Running on reserve credits — ${allowanceLabel} allowance resets in ${formatResetIn(resetIso)}`
                : isAtLimit
                ? `${limitLabel} limit reached — resets ${formatResetIn(resetIso)}`
                : `Approaching ${flags?.dailyNear ? "daily" : "weekly"} limit`}
            </span>
          </div>
          {onTopUp && !isRunningOnReserve && (
            <button
              type="button"
              onClick={onTopUp}
              className="flex shrink-0 items-center gap-1 rounded-full bg-purple-600 px-2 py-0.5 text-[10px] font-semibold text-white transition-colors hover:bg-purple-700"
            >
              <Plus className="h-3 w-3" />
              Top up
            </button>
          )}
        </div>
      )}
    </div>
  )
}
