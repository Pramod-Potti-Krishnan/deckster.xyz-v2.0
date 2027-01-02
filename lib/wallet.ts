import { prisma } from "@/lib/prisma"
import type { PrismaClient, Prisma } from "@prisma/client"
import { isUniqueViolation } from "@/lib/billing/security" // BILLING-SECURITY

type TransactionClient = Omit<PrismaClient, "$connect" | "$disconnect" | "$on" | "$transaction" | "$use" | "$extends">

export type WalletTransactionReason =
  | "coupon_redemption"
  | "token_usage"
  | "card_topup"
  | "admin_adjust"
  | "refund_clawback" // BILLING-SECURITY

interface WalletMutationParams {
  userId: string
  amountCents: number
  reason: WalletTransactionReason
  sourceRef?: string
  tokens?: number
  metadata?: Prisma.JsonValue
  tx?: TransactionClient
  allowNegative?: boolean // BILLING-SECURITY: a refund / dispute clawback (STUDIO_BILLING_COUPON_TIER_HARDENING) may take the balance below zero
}

async function mutateWallet(
  type: "credit" | "debit",
  params: WalletMutationParams,
): Promise<{ balanceAfterCents: number; transactionId: string }> {
  const { userId, amountCents, reason, sourceRef, tokens, metadata, tx } = params
  const allowNegative = params.allowNegative === true // BILLING-SECURITY
  if (amountCents <= 0) throw new Error("amountCents must be positive")

  const run = async (client: TransactionClient) => {
    if (sourceRef) {
      const existing = await client.walletTransaction.findUnique({
        where: { sourceRef },
        select: { id: true, balanceAfterCents: true },
      })
      if (existing) {
        return { balanceAfterCents: existing.balanceAfterCents, transactionId: existing.id }
      }
    }

    const delta = type === "credit" ? amountCents : -amountCents

    const user = await client.user.update({
      where: { id: userId },
      data: { walletBalanceCents: { increment: delta } },
      select: { walletBalanceCents: true },
    })

    // BILLING-SECURITY begin wallet-negative
    if (user.walletBalanceCents < 0 && !allowNegative) {
    // BILLING-SECURITY end wallet-negative
      throw new InsufficientFundsError(user.walletBalanceCents - delta, amountCents)
    }

    const txn = await client.walletTransaction.create({
      data: {
        userId,
        type,
        amountCents,
        reason,
        balanceAfterCents: user.walletBalanceCents,
        sourceRef: sourceRef ?? undefined,
        tokens: tokens ?? undefined,
        metadata: metadata ?? undefined,
      },
    })

    return { balanceAfterCents: user.walletBalanceCents, transactionId: txn.id }
  }

  if (tx) return run(tx)
  // BILLING-SECURITY begin wallet-race
  try {
    return await prisma.$transaction(async (txClient) => run(txClient))
  } catch (error) {
    // B9: a concurrent duplicate with the same sourceRef lost the race on the unique index (Prisma P2002, by code). The winner's row is the result.
    if (sourceRef && isUniqueViolation(error)) {
      const existing = await prisma.walletTransaction.findUnique({ where: { sourceRef }, select: { id: true, balanceAfterCents: true } })
      if (existing) return { balanceAfterCents: existing.balanceAfterCents, transactionId: existing.id }
    }
    throw error
  }
  // BILLING-SECURITY end wallet-race
}

export async function creditWallet(params: WalletMutationParams) {
  return mutateWallet("credit", params)
}

export async function debitWallet(params: WalletMutationParams) {
  return mutateWallet("debit", params)
}
// BILLING-SECURITY begin wallet-clawback

/** Refund / dispute clawback (STUDIO_BILLING_COUPON_TIER_HARDENING): a debit that may take the balance negative, which blocks further spend. */
export async function clawbackWallet(params: Omit<WalletMutationParams, "reason" | "allowNegative">) {
  return mutateWallet("debit", { ...params, reason: "refund_clawback", allowNegative: true })
}
// BILLING-SECURITY end wallet-clawback

/**
 * Record plan-included token usage in the ledger WITHOUT touching the prepaid
 * balance. Within-cap turns are covered by the (virtual) monthly plan
 * allowance, so only the ledger row is written — the wallet is reserved for
 * overflow once a cap is hit. Idempotent via `sourceRef`.
 */
export async function recordPlanUsage(params: {
  userId: string
  amountCents: number
  tokens?: number
  sourceRef?: string
  metadata?: Prisma.JsonValue
  tx?: TransactionClient
}): Promise<{ balanceAfterCents: number; transactionId: string }> {
  const { userId, amountCents, tokens, sourceRef, metadata, tx } = params

  const run = async (client: TransactionClient) => {
    if (sourceRef) {
      const existing = await client.walletTransaction.findUnique({
        where: { sourceRef },
        select: { id: true, balanceAfterCents: true },
      })
      if (existing) {
        return { balanceAfterCents: existing.balanceAfterCents, transactionId: existing.id }
      }
    }

    const user = await client.user.findUniqueOrThrow({
      where: { id: userId },
      select: { walletBalanceCents: true },
    })

    const txn = await client.walletTransaction.create({
      data: {
        userId,
        type: "debit",
        amountCents,
        reason: "token_usage",
        balanceAfterCents: user.walletBalanceCents,
        sourceRef: sourceRef ?? undefined,
        tokens: tokens ?? undefined,
        metadata: metadata ?? undefined,
      },
    })

    return { balanceAfterCents: user.walletBalanceCents, transactionId: txn.id }
  }

  if (tx) return run(tx)
  return prisma.$transaction(async (txClient) => run(txClient))
}

export async function getBalance(userId: string): Promise<number> {
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: { walletBalanceCents: true },
  })
  return user.walletBalanceCents
}

export async function getTransactions(userId: string, limit = 20) {
  return prisma.walletTransaction.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    take: limit,
  })
}

export class InsufficientFundsError extends Error {
  public readonly currentBalanceCents: number
  public readonly requestedCents: number

  constructor(currentBalanceCents: number, requestedCents: number) {
    super(`Insufficient funds: balance ${currentBalanceCents}, requested ${requestedCents}`)
    this.name = "InsufficientFundsError"
    this.currentBalanceCents = currentBalanceCents
    this.requestedCents = requestedCents
  }
}

export class ReceiptOwnerConflictError extends Error {
  public readonly sourceRef: string

  constructor(sourceRef: string) {
    super(`Receipt sourceRef belongs to a different owner: ${sourceRef}`)
    this.name = "ReceiptOwnerConflictError"
    this.sourceRef = sourceRef
  }
}

export interface PlanFirstTokenUsageParams {
  userId: string
  sessionId: string
  messageId: string
  tokens: number
  costCents: number
  actionType?: string | null
  detached?: boolean
  monthlyOnly: boolean
  windowStarts: { dayStart: Date; weekStart: Date; monthStart: Date }
  resolveCaps: (userId: string, storedTier: unknown) => {
    tier: "free" | "starter" | "pro" | "premium"
    caps: { dailyCents: number; weeklyCents: number; monthlyCents: number }
  }
  fitsWithinCaps: (
    caps: { dailyCents: number; weeklyCents: number; monthlyCents: number },
    spent: { dailyCents: number; weeklyCents: number; monthlyCents: number },
    costCents: number,
  ) => boolean
  onOverCap?: (info: { userId: string; costCents: number }) => void
}

export interface PlanFirstTokenUsageResult {
  duplicate: boolean
  tier: "free" | "starter" | "pro" | "premium"
  costCents: number
  deducted: boolean
  source: "plan" | "topup"
  capped: boolean
  balanceAfterCents: number
  transactionId: string
}

function readExistingReceiptOutcome(
  existing: { id: string; userId: string; amountCents: number; balanceAfterCents: number; metadata: unknown },
  userId: string,
  tier: "free" | "starter" | "pro" | "premium",
  sourceRef: string,
): PlanFirstTokenUsageResult {
  if (existing.userId !== userId) {
    throw new ReceiptOwnerConflictError(sourceRef)
  }
  const meta =
    existing.metadata && typeof existing.metadata === "object" && !Array.isArray(existing.metadata)
      ? (existing.metadata as Record<string, unknown>)
      : null
  const isTopup = meta?.source === "topup"
  return {
    duplicate: true,
    tier,
    costCents: existing.amountCents,
    deducted: isTopup,
    source: isTopup ? "topup" : "plan",
    capped: Boolean(meta?.capped),
    balanceAfterCents: existing.balanceAfterCents,
    transactionId: existing.id,
  }
}

/**
 * Piece 051 (SERVER_TURN_RECEIPTS_ENABLED): apply a server-delivered turn receipt
 * once per wide `token_usage` message ID, under the owner's row lock (`auth_users`),
 * using plan-first accounting before overflowing to prepaid reserve.
 */
export async function applyPlanFirstTokenUsageDebit(
  params: PlanFirstTokenUsageParams,
): Promise<PlanFirstTokenUsageResult> {
  const {
    userId,
    sessionId,
    messageId,
    tokens,
    costCents,
    actionType,
    detached,
    monthlyOnly,
    windowStarts,
    resolveCaps,
    fitsWithinCaps,
    onOverCap,
  } = params
  const sourceRef = `token_usage:${messageId}`

  let resolvedTier: "free" | "starter" | "pro" | "premium" = "free"

  try {
    return await prisma.$transaction(async (tx) => {
      // Acquire exclusive PostgreSQL row lock on the owner before reading caps/balance/receipts.
      const lockedUser = await tx.user.update({
        where: { id: userId },
        data: { walletBalanceCents: { increment: 0 } },
        select: { id: true, tier: true, walletBalanceCents: true },
      })

      const { tier, caps } = resolveCaps(userId, lockedUser.tier)
      resolvedTier = tier

      const existing = await tx.walletTransaction.findUnique({
        where: { sourceRef },
        select: { id: true, userId: true, amountCents: true, balanceAfterCents: true, metadata: true },
      })
      if (existing) {
        return readExistingReceiptOutcome(existing, userId, tier, sourceRef)
      }

      if (costCents <= 0) {
        return {
          duplicate: false,
          tier,
          costCents: 0,
          deducted: false,
          source: "plan",
          capped: false,
          balanceAfterCents: lockedUser.walletBalanceCents,
          transactionId: "",
        }
      }

      const sumSince = (gte: Date) =>
        tx.walletTransaction.aggregate({
          where: { userId, reason: "token_usage", createdAt: { gte } },
          _sum: { amountCents: true },
        })

      let dailyCents = 0
      let weeklyCents = 0
      let monthlyCents = 0
      if (monthlyOnly) {
        const monthSum = await sumSince(windowStarts.monthStart)
        monthlyCents = monthSum._sum.amountCents ?? 0
      } else {
        const [daySum, weekSum, monthSum] = await Promise.all([
          sumSince(windowStarts.dayStart),
          sumSince(windowStarts.weekStart),
          sumSince(windowStarts.monthStart),
        ])
        dailyCents = daySum._sum.amountCents ?? 0
        weeklyCents = weekSum._sum.amountCents ?? 0
        monthlyCents = monthSum._sum.amountCents ?? 0
      }

      const baseMeta = {
        messageId,
        sessionId,
        tokens,
        actionType: actionType ?? null,
        costCents,
        receiptSource: "server",
        ...(detached ? { detached: true } : {}),
      }

      if (fitsWithinCaps(caps, { dailyCents, weeklyCents, monthlyCents }, costCents)) {
        const recorded = await recordPlanUsage({
          userId,
          amountCents: costCents,
          tokens,
          sourceRef,
          metadata: { ...baseMeta, source: "plan" },
          tx,
        })
        return {
          duplicate: false,
          tier,
          costCents,
          deducted: false,
          source: "plan",
          capped: false,
          balanceAfterCents: recorded.balanceAfterCents,
          transactionId: recorded.transactionId,
        }
      }

      if (lockedUser.walletBalanceCents >= costCents) {
        const debited = await debitWallet({
          userId,
          amountCents: costCents,
          reason: "token_usage",
          sourceRef,
          tokens,
          metadata: { ...baseMeta, source: "topup" },
          tx,
        })
        return {
          duplicate: false,
          tier,
          costCents,
          deducted: true,
          source: "topup",
          capped: false,
          balanceAfterCents: debited.balanceAfterCents,
          transactionId: debited.transactionId,
        }
      }

      onOverCap?.({ userId, costCents })
      const recorded = await recordPlanUsage({
        userId,
        amountCents: costCents,
        tokens,
        sourceRef,
        metadata: { ...baseMeta, source: "plan", capped: true },
        tx,
      })
      return {
        duplicate: false,
        tier,
        costCents,
        deducted: false,
        source: "plan",
        capped: true,
        balanceAfterCents: recorded.balanceAfterCents,
        transactionId: recorded.transactionId,
      }
    })
  } catch (error) {
    if (isUniqueViolation(error)) {
      const existing = await prisma.walletTransaction.findUnique({
        where: { sourceRef },
        select: { id: true, userId: true, amountCents: true, balanceAfterCents: true, metadata: true },
      })
      if (existing) {
        return readExistingReceiptOutcome(existing, userId, resolvedTier, sourceRef)
      }
    }
    throw error
  }
}
