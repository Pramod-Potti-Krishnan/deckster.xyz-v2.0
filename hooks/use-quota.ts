import { useCallback, useEffect, useRef, useState } from "react"
import { useSession } from "next-auth/react"
import type { TokenUsagePayload } from "@/hooks/use-deckster-websocket-v2"
import { isBuildBlockedByQuota } from "@/lib/quota/build-quota"

function isStudioBuildQuotaStrictClientOn(): boolean {
  try {
    return typeof process !== "undefined" && process.env.NEXT_PUBLIC_STUDIO_BUILD_QUOTA_STRICT_ENABLED === "true"
  } catch {
    return false
  }
}

function isStudioServerTurnReceiptsClientOn(): boolean {
  try {
    return typeof process !== "undefined" && process.env.NEXT_PUBLIC_STUDIO_SERVER_TURN_RECEIPTS_ENABLED === "true"
  } catch {
    return false
  }
}

export interface QuotaStatus {
  tier: "free" | "starter" | "pro" | "premium"
  tierLabel: string
  caps: { monthlyCents: number; weeklyCents: number; dailyCents: number }
  spent: { dailyCents: number; weeklyCents: number; monthlyCents: number }
  remainingPct: { daily: number; weekly: number; monthly: number }
  flags: {
    dailyNear: boolean
    dailyAt: boolean
    weeklyNear: boolean
    weeklyAt: boolean
    monthlyNear?: boolean
    monthlyAt?: boolean
  }
  walletBalanceCents: number
  resetAt: { daily: string; weekly: string; monthly?: string }
  totals: {
    monthTokens: number
    monthSpendCents: number
    lifetimeTokens: number
    lifetimeSpendCents: number
  }
}

export interface QuotaState {
  status: QuotaStatus | null
  isLoading: boolean
  lastCostCents: number | null
  /** Last turn drew from the prepaid reserve (over a plan cap). */
  overflow: boolean
  /** Hit a cap but the reserve couldn't cover it — block further sends. */
  capped: boolean
  /** Piece 051 (NEXT_PUBLIC_STUDIO_SERVER_TURN_RECEIPTS_ENABLED): true when a turn receipt was missing on server refresh. */
  missingReceipt?: boolean
  refetch: () => Promise<void>
}

/**
 * Owns the builder's quota picture. On mount it fetches the current status; on
 * each new Director turn it posts the token usage (which records the ledger row
 * and returns a fresh snapshot), so the rings stay in sync without a race.
 */
export function useQuota(
  tokenUsage: TokenUsagePayload | null,
  messageId: string | undefined,
): QuotaState {
  const { data: session } = useSession()
  const userId = session?.user?.id

  const [status, setStatus] = useState<QuotaStatus | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [lastCostCents, setLastCostCents] = useState<number | null>(null)
  const [overflow, setOverflow] = useState(false)
  const [capped, setCapped] = useState(false)
  const [missingReceipt, setMissingReceipt] = useState(false)

  const processedRef = useRef<Set<string>>(new Set())
  const lastPayloadRef = useRef<string | null>(null)
  const missingReceiptRef = useRef(false)

  const refetch = useCallback(async () => {
    if (!userId) {
      setIsLoading(false)
      return
    }
    const strictOn = isStudioBuildQuotaStrictClientOn()
    const receiptsOn = isStudioServerTurnReceiptsClientOn()
    try {
      const res = strictOn || receiptsOn
        ? await fetch("/api/usage/quota", { cache: "no-store" })
        : await fetch("/api/usage/quota")
      if (res.ok) {
        const data: QuotaStatus = await res.json()
        setStatus(data)
        setCapped(
          (receiptsOn && missingReceiptRef.current) ||
            (strictOn
              ? isBuildBlockedByQuota(data, { strict: true })
              : data.flags.dailyAt || data.flags.weeklyAt),
        )
      }
    } catch {
      // Non-fatal: keep the last known status.
    } finally {
      setIsLoading(false)
    }
  }, [userId])

  useEffect(() => {
    refetch()
  }, [refetch])

  const debit = useCallback(
    async (msgId: string, tokens: number, actionType: string | null) => {
      if (processedRef.current.has(msgId)) return
      processedRef.current.add(msgId)

      const strictOn = isStudioBuildQuotaStrictClientOn()
      const receiptsOn = isStudioServerTurnReceiptsClientOn()

      if (receiptsOn) {
        try {
          const res = await fetch("/api/wallet/debit", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            cache: "no-store",
            body: JSON.stringify({ messageId: msgId, refreshOnly: true }),
          })
          const data = await res.json().catch(() => null)
          if (data?.quota) {
            setStatus(data.quota as QuotaStatus)
          }
          if (!res.ok || data?.receiptFound !== true || data?.blocked === true) {
            processedRef.current.delete(msgId)
            missingReceiptRef.current = true
            setMissingReceipt(true)
            setCapped(true)
            if (!data?.quota) void refetch()
            return
          }
          missingReceiptRef.current = false
          setMissingReceipt(false)
          if (data.quota) {
            setCapped(
              Boolean(data.capped) ||
                (strictOn
                  ? isBuildBlockedByQuota(data.quota as QuotaStatus, { strict: true })
                  : data.quota.flags.dailyAt || data.quota.flags.weeklyAt),
            )
          }
          setLastCostCents(typeof data.costCents === "number" ? data.costCents : null)
          setOverflow(Boolean(data.deducted))
        } catch {
          processedRef.current.delete(msgId)
          missingReceiptRef.current = true
          setMissingReceipt(true)
          setCapped(true)
        }
        return
      }

      try {
        const res = await fetch("/api/wallet/debit", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ messageId: msgId, tokens, actionType }),
        })
        if (!res.ok) {
          processedRef.current.delete(msgId)
          return
        }
        const data = await res.json()
        if (data.quota) {
          setStatus(data.quota as QuotaStatus)
          setCapped(
            Boolean(data.capped) ||
              (strictOn
                ? isBuildBlockedByQuota(data.quota as QuotaStatus, { strict: true })
                : data.quota.flags.dailyAt || data.quota.flags.weeklyAt),
          )
        }
        setLastCostCents(typeof data.costCents === "number" ? data.costCents : null)
        setOverflow(Boolean(data.deducted))
      } catch {
        // Network hiccup — idempotent sourceRef makes a retry safe next turn.
        processedRef.current.delete(msgId)
      }
    },
    [refetch],
  )

  useEffect(() => {
    if (!tokenUsage || !messageId) return
    const turnTokens = tokenUsage.turn?.total_tokens
    if (!turnTokens || turnTokens <= 0) return

    const payloadKey = `${messageId}:${turnTokens}`
    if (payloadKey === lastPayloadRef.current) return
    lastPayloadRef.current = payloadKey

    debit(messageId, turnTokens, tokenUsage.action_type)
  }, [tokenUsage, messageId, debit])

  return {
    status,
    isLoading,
    lastCostCents,
    overflow,
    capped: isStudioServerTurnReceiptsClientOn() ? capped || missingReceipt : capped,
    ...(isStudioServerTurnReceiptsClientOn() ? { missingReceipt } : {}),
    refetch,
  }
}
