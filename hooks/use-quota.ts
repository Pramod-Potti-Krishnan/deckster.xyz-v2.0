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

const WIDE_TOKEN_USAGE_MESSAGE_ID_RE = /^msg_[0-9a-f]{32}$/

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
  /** Piece 051 / 076 (CA2-2525 §D.2, CA2-2527 §B.2): re-ask precheck/quota for a missing receipt; clears missingReceipt if receipt arrived. */
  recheckMissingReceipt?: () => Promise<{ ok: boolean; code?: string }>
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

  const ownerRef = useRef<string | undefined>(userId)
  const ownerEpochRef = useRef<number>(0)
  const effectOwnerRef = useRef<string | undefined>(userId)
  const processedRef = useRef<Set<string>>(new Set())
  const lastPayloadRef = useRef<string | null>(null)
  const missingReceiptRef = useRef(false)
  const unresolvedReceiptIdsRef = useRef<Set<string>>(new Set())
  const resolvedReceiptIdsRef = useRef<Set<string>>(new Set())
  const recheckInFlightByKeyRef = useRef<Map<string, Promise<{ ok: boolean; code?: string }>>>(new Map())

  if (ownerRef.current !== userId) {
    ownerRef.current = userId
    ownerEpochRef.current += 1
    processedRef.current = new Set()
    const staleTurnTokens = tokenUsage?.turn?.total_tokens
    lastPayloadRef.current =
      tokenUsage && messageId && typeof staleTurnTokens === "number" && staleTurnTokens > 0
        ? `${messageId}:${staleTurnTokens}`
        : null
    missingReceiptRef.current = false
    unresolvedReceiptIdsRef.current = new Set()
    resolvedReceiptIdsRef.current = new Set()
    recheckInFlightByKeyRef.current = new Map()
  }

  useEffect(() => {
    if (effectOwnerRef.current === userId) return
    effectOwnerRef.current = userId
    setStatus(null)
    setLastCostCents(null)
    setOverflow(false)
    setCapped(false)
    setMissingReceipt(false)
  }, [userId])

  const refetchInternal = useCallback(
    async (opts?: { clearOnFailure?: boolean; expectedEpoch?: number }): Promise<boolean> => {
      const epoch = opts?.expectedEpoch ?? ownerEpochRef.current
      if (!userId) {
        if (ownerEpochRef.current === epoch) setIsLoading(false)
        return false
      }
      const strictOn = isStudioBuildQuotaStrictClientOn()
      const receiptsOn = isStudioServerTurnReceiptsClientOn()
      try {
        const res = strictOn || receiptsOn
          ? await fetch("/api/usage/quota", { cache: "no-store" })
          : await fetch("/api/usage/quota")
        if (ownerEpochRef.current !== epoch) return false
        if (res.ok) {
          const data: QuotaStatus | null = await res.json().catch(() => null)
          if (ownerEpochRef.current !== epoch) return false
          const validQuota = Boolean(
            data &&
              typeof data === "object" &&
              (Boolean(data.caps && typeof data.caps === "object") ||
                (typeof data.walletBalanceCents === "number" && Number.isFinite(data.walletBalanceCents))),
          )
          if (validQuota && data) {
            setStatus(data)
            setCapped(
              (receiptsOn && unresolvedReceiptIdsRef.current.size > 0) ||
                (strictOn
                  ? isBuildBlockedByQuota(data, { strict: true })
                  : Boolean(data.flags?.dailyAt || data.flags?.weeklyAt)),
            )
            return true
          }
        }
        if (opts?.clearOnFailure) {
          setStatus(null)
        }
        return false
      } catch {
        // Non-fatal on ordinary refetch; clear displayed old balance when explicitly requested after receipt confirmation.
        if (ownerEpochRef.current === epoch && opts?.clearOnFailure) {
          setStatus(null)
        }
        return false
      } finally {
        if (ownerEpochRef.current === epoch) setIsLoading(false)
      }
    },
    [userId],
  )

  const refetch = useCallback(async () => {
    await refetchInternal()
  }, [refetchInternal])

  useEffect(() => {
    refetch()
  }, [refetch])

  const debit = useCallback(
    async (msgId: string, tokens: number, actionType: string | null) => {
      if (processedRef.current.has(msgId)) return
      processedRef.current.add(msgId)

      const strictOn = isStudioBuildQuotaStrictClientOn()
      const receiptsOn = isStudioServerTurnReceiptsClientOn()
      const epoch = ownerEpochRef.current

      if (receiptsOn) {
        if (!WIDE_TOKEN_USAGE_MESSAGE_ID_RE.test(msgId)) {
          await refetch()
          return
        }
        try {
          const res = await fetch("/api/wallet/debit", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            cache: "no-store",
            body: JSON.stringify({ messageId: msgId, refreshOnly: true }),
          })
          if (ownerEpochRef.current !== epoch) return
          const data = await res.json().catch(() => null)
          if (ownerEpochRef.current !== epoch) return
          const receiptResolved =
            res.ok && data?.blocked !== true && (data?.receiptFound === true || data?.receiptRequired === false)
          if (!receiptResolved) {
            processedRef.current.delete(msgId)
            if (resolvedReceiptIdsRef.current.has(msgId)) return
            unresolvedReceiptIdsRef.current.add(msgId)
            missingReceiptRef.current = true
            setMissingReceipt(true)
            setCapped(true)
            return
          }
          resolvedReceiptIdsRef.current.add(msgId)
          unresolvedReceiptIdsRef.current.delete(msgId)
          const hasRemainingUnresolved = unresolvedReceiptIdsRef.current.size > 0
          missingReceiptRef.current = hasRemainingUnresolved
          setMissingReceipt(hasRemainingUnresolved)
          if (hasRemainingUnresolved) {
            setCapped(true)
            return
          }
          if (data?.quota) {
            setStatus(data.quota as QuotaStatus)
            setCapped(
              Boolean(data.capped) ||
                (strictOn
                  ? isBuildBlockedByQuota(data.quota as QuotaStatus, { strict: true })
                  : Boolean(data.quota.flags?.dailyAt || data.quota.flags?.weeklyAt)),
            )
          }
          setLastCostCents(typeof data?.costCents === "number" ? data.costCents : null)
          setOverflow(Boolean(data?.deducted))
        } catch {
          if (ownerEpochRef.current !== epoch) return
          processedRef.current.delete(msgId)
          if (resolvedReceiptIdsRef.current.has(msgId)) return
          unresolvedReceiptIdsRef.current.add(msgId)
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
        if (ownerEpochRef.current !== epoch) return
        if (!res.ok) {
          processedRef.current.delete(msgId)
          return
        }
        const data = await res.json()
        if (ownerEpochRef.current !== epoch) return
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
        if (ownerEpochRef.current === epoch) processedRef.current.delete(msgId)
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

  const recheckMissingReceipt = useCallback(async (): Promise<{ ok: boolean; code?: string }> => {
    if (!isStudioServerTurnReceiptsClientOn()) return { ok: true }
    const epoch = ownerEpochRef.current
    const requestedMessageId = unresolvedReceiptIdsRef.current.values().next().value as string | undefined
    if (!requestedMessageId) {
      missingReceiptRef.current = false
      setMissingReceipt(false)
      return { ok: true }
    }
    const flightKey = `${epoch}:${requestedMessageId}`
    const existingFlight = recheckInFlightByKeyRef.current.get(flightKey)
    if (existingFlight) return existingFlight
    const run = (async (): Promise<{ ok: boolean; code?: string }> => {
      try {
        const url = WIDE_TOKEN_USAGE_MESSAGE_ID_RE.test(requestedMessageId)
          ? `/api/wallet/precheck?messageId=${encodeURIComponent(requestedMessageId)}`
          : "/api/wallet/precheck"
        const res = await fetch(url, { method: "GET", cache: "no-store" })
        if (ownerEpochRef.current !== epoch) return { ok: false, code: "usage_unavailable" }
        const body = await res.json().catch(() => null)
        if (ownerEpochRef.current !== epoch) return { ok: false, code: "usage_unavailable" }
        const precheckOk =
          res.status === 200 &&
          Boolean(
            body &&
              typeof body === "object" &&
              (body as { checked?: unknown }).checked === true &&
              (body as { ok?: unknown }).ok === true,
          )
        if (precheckOk) {
          resolvedReceiptIdsRef.current.add(requestedMessageId)
          unresolvedReceiptIdsRef.current.delete(requestedMessageId)
          if (unresolvedReceiptIdsRef.current.size > 0) {
            missingReceiptRef.current = true
            setMissingReceipt(true)
            setCapped(true)
            return { ok: false, code: "missing_turn_receipt" }
          }
          missingReceiptRef.current = false
          setMissingReceipt(false)
          const reloaded = await refetchInternal({ clearOnFailure: true, expectedEpoch: epoch })
          if (ownerEpochRef.current !== epoch) return { ok: false, code: "usage_unavailable" }
          if (unresolvedReceiptIdsRef.current.size > 0) {
            missingReceiptRef.current = true
            setMissingReceipt(true)
            setCapped(true)
            return { ok: false, code: "missing_turn_receipt" }
          }
          if (!reloaded) {
            setCapped(true)
            return { ok: false, code: "usage_unavailable" }
          }
          return { ok: true }
        }
        const code =
          body && typeof body === "object" && typeof (body as { code?: unknown }).code === "string"
            ? ((body as { code: string }).code || undefined)
            : undefined
        if (res.status === 402 && body && typeof body === "object" && (body as { quota?: unknown }).quota) {
          resolvedReceiptIdsRef.current.add(requestedMessageId)
          unresolvedReceiptIdsRef.current.delete(requestedMessageId)
          if (unresolvedReceiptIdsRef.current.size > 0) {
            missingReceiptRef.current = true
            setMissingReceipt(true)
            setCapped(true)
            return { ok: false, code: "missing_turn_receipt" }
          }
          setStatus((body as { quota: QuotaStatus }).quota)
          setCapped(true)
          missingReceiptRef.current = false
          setMissingReceipt(false)
          return { ok: false, code: code ?? "wallet_capped" }
        }
        const stillMissing = unresolvedReceiptIdsRef.current.size > 0
        missingReceiptRef.current = stillMissing
        setMissingReceipt(stillMissing)
        if (stillMissing) setCapped(true)
        return { ok: false, code: code ?? "usage_unavailable" }
      } catch {
        if (ownerEpochRef.current !== epoch) return { ok: false, code: "usage_unavailable" }
        const stillMissing = unresolvedReceiptIdsRef.current.size > 0
        missingReceiptRef.current = stillMissing
        setMissingReceipt(stillMissing)
        if (stillMissing) setCapped(true)
        return { ok: false, code: "usage_unavailable" }
      } finally {
        recheckInFlightByKeyRef.current.delete(flightKey)
      }
    })()
    recheckInFlightByKeyRef.current.set(flightKey, run)
    return run
  }, [refetchInternal])

  return {
    status,
    isLoading,
    lastCostCents,
    overflow,
    capped: isStudioServerTurnReceiptsClientOn() ? capped || missingReceipt : capped,
    ...(isStudioServerTurnReceiptsClientOn() ? { missingReceipt, recheckMissingReceipt } : {}),
    refetch,
  }
}
