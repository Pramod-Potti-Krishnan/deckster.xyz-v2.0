import { createHmac, timingSafeEqual } from "node:crypto"
import { NextRequest, NextResponse } from "next/server"
import { getServerSession } from "next-auth"
import { authOptions } from "@/lib/auth-options"
import { prisma } from "@/lib/prisma"
import { getServerTier } from "@/lib/quota/server-tier"
import {
  debitWallet,
  recordPlanUsage,
  InsufficientFundsError,
  applyPlanFirstTokenUsageDebit,
  ReceiptOwnerConflictError,
} from "@/lib/wallet"
import { tokensToUsdCents } from "@/lib/pricing/tokens"
import {
  getQuotaStatus,
  getQuotaCaps,
  resolveUatMonthlyCapCents,
  fitsWithinCaps,
  isStudioBuildQuotaStrictEnabled,
  type Tier,
} from "@/lib/quota/quota"
import { isBuildBlockedByQuota } from "@/lib/quota/build-quota"
import { startOfDayEastUtc, startOfWeekEastUtc, startOfMonthEastUtc } from "@/lib/quota/est-time"
import { flatDebitEnabled, monthlyOnlyCaps, preBuildCapCheck, startOfMonthUtc } from "@/lib/billing/wallet-debit-source" // BILLING-F4F6

const SERVER_TURN_RECEIPTS_MAX_BODY_BYTES = 16384
const SERVER_TURN_RECEIPTS_MAX_SKEW_SECONDS = 300
const SERVER_TURN_RECEIPTS_MAX_TOKENS = 100_000_000
const RECEIPT_TIMESTAMP_RE = /^[0-9]{1,12}$/
const RECEIPT_SIGNATURE_RE = /^sha256=[0-9a-f]{64}$/
const RECEIPT_SECRET_SHAPE_RE = /^[\x21-\x7e]{8,512}$/
const RECEIPT_USER_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,254}$/
const WIDE_TOKEN_USAGE_MESSAGE_ID_RE = /^msg_[0-9a-f]{32}$/
const RECEIPT_NO_STORE = { "Cache-Control": "no-store" }
const RECEIPT_TIERS: readonly Tier[] = ["free", "starter", "pro", "premium"]

function isServerTurnReceiptsEnabled(): boolean {
  try {
    return process.env.SERVER_TURN_RECEIPTS_ENABLED === "true"
  } catch {
    return false
  }
}

function receiptRespond(status: number, body: Record<string, unknown>) {
  return NextResponse.json(body, { status, headers: RECEIPT_NO_STORE })
}

function readReceiptSignaturePair(request: NextRequest):
  | { kind: "none" }
  | { kind: "invalid" }
  | { kind: "present"; timestamp: string; signature: string } {
  const trTs = request.headers.get("x-turn-receipt-timestamp")
  const trSig = request.headers.get("x-turn-receipt-signature")
  const mrTs = request.headers.get("x-mr-timestamp")
  const mrSig = request.headers.get("x-mr-signature")
  const hasTr = trTs !== null || trSig !== null
  const hasMr = mrTs !== null || mrSig !== null
  if (!hasTr && !hasMr) return { kind: "none" }
  if (hasTr && hasMr) return { kind: "invalid" }
  const timestamp = hasTr ? trTs : mrTs
  const signature = hasTr ? trSig : mrSig
  if (!timestamp || !signature) return { kind: "invalid" }
  return { kind: "present", timestamp, signature }
}

function verifyTurnReceiptSignature(
  secret: string,
  timestamp: string,
  signature: string,
  raw: Buffer,
  nowSeconds: number,
): boolean {
  if (!RECEIPT_TIMESTAMP_RE.test(timestamp) || !RECEIPT_SIGNATURE_RE.test(signature)) return false
  if (Math.abs(nowSeconds - Number(timestamp)) > SERVER_TURN_RECEIPTS_MAX_SKEW_SECONDS) return false
  const expected = createHmac("sha256", secret).update(`${timestamp}.`).update(raw).digest()
  const given = Buffer.from(signature.slice("sha256=".length), "hex")
  return given.length === expected.length && timingSafeEqual(given, expected)
}

function readPairedStringField(
  obj: Record<string, unknown>,
  camelKey: string,
  snakeKey: string,
): { ok: true; value: string | null } | { ok: false } {
  const a = obj[camelKey]
  const b = obj[snakeKey]
  if (a !== undefined && typeof a !== "string") return { ok: false }
  if (b !== undefined && typeof b !== "string") return { ok: false }
  if (typeof a === "string" && typeof b === "string" && a !== b) return { ok: false }
  const chosen = (typeof a === "string" ? a : typeof b === "string" ? b : "").trim()
  return { ok: true, value: chosen || null }
}

async function handleServerTurnReceiptPost(request: NextRequest, sigPair: { timestamp: string; signature: string }) {
  const secret = process.env.SERVER_TURN_RECEIPTS_SECRET ?? ""
  if (!RECEIPT_SECRET_SHAPE_RE.test(secret)) {
    return receiptRespond(503, { error: "server_turn_receipts_unconfigured" })
  }
  const declared = Number(request.headers.get("content-length") ?? "0")
  if (Number.isFinite(declared) && declared > SERVER_TURN_RECEIPTS_MAX_BODY_BYTES) {
    return receiptRespond(413, { error: "request_too_large" })
  }
  const raw = Buffer.from(await request.arrayBuffer())
  if (raw.length > SERVER_TURN_RECEIPTS_MAX_BODY_BYTES) {
    return receiptRespond(413, { error: "request_too_large" })
  }
  if (!verifyTurnReceiptSignature(secret, sigPair.timestamp, sigPair.signature, raw, Math.floor(Date.now() / 1000))) {
    return receiptRespond(401, { error: "invalid_signature" })
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(raw.toString("utf8"))
  } catch {
    return receiptRespond(400, { error: "Invalid JSON body" })
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return receiptRespond(400, { error: "Invalid JSON body" })
  }
  const body = parsed as Record<string, unknown>

  const userField = readPairedStringField(body, "userId", "user_id")
  if (!userField.ok || !userField.value || !RECEIPT_USER_ID_RE.test(userField.value)) {
    return receiptRespond(400, { error: "userId is required" })
  }
  const sessionField = readPairedStringField(body, "sessionId", "session_id")
  if (!sessionField.ok || !sessionField.value || sessionField.value.length > 255) {
    return receiptRespond(400, { error: "sessionId is required" })
  }
  const msgField = readPairedStringField(body, "messageId", "message_id")
  if (!msgField.ok || !msgField.value || !WIDE_TOKEN_USAGE_MESSAGE_ID_RE.test(msgField.value)) {
    return receiptRespond(400, { error: "wide token_usage messageId is required" })
  }
  const tokens = body.tokens
  if (typeof tokens !== "number" || !Number.isFinite(tokens) || tokens <= 0 || tokens > SERVER_TURN_RECEIPTS_MAX_TOKENS) {
    return receiptRespond(400, { error: "tokens must be a positive number" })
  }
  const actionRaw = body.actionType ?? body.action_type ?? null
  const actionType = typeof actionRaw === "string" ? actionRaw : null
  const detached = body.detached === true

  const userId = userField.value
  const sessionId = sessionField.value
  const messageId = msgField.value

  // Match owner and session in the database (covers detached turns too).
  const chatSession = await prisma.chatSession.findUnique({
    where: { id: sessionId },
    select: { id: true, userId: true, status: true },
  })
  if (!chatSession) {
    return receiptRespond(404, { error: "Session not found" })
  }
  if (chatSession.userId !== userId) {
    return receiptRespond(403, { error: "Session owner mismatch" })
  }

  if (!flatDebitEnabled()) {
    return receiptRespond(200, {
      costCents: 0,
      deducted: false,
      source: "router",
      capped: false,
      duplicate: false,
      receipt: "server",
      ignoredClientAmount: true,
    })
  }

  const now = new Date()
  const monthlyOnly = monthlyOnlyCaps()
  const costCents = tokensToUsdCents(tokens)

  try {
    const applied = await applyPlanFirstTokenUsageDebit({
      userId,
      sessionId,
      messageId,
      tokens,
      costCents,
      actionType,
      detached,
      monthlyOnly,
      windowStarts: {
        dayStart: startOfDayEastUtc(now),
        weekStart: startOfWeekEastUtc(now),
        monthStart: monthlyOnly ? startOfMonthUtc(now) : startOfMonthEastUtc(now),
      },
      resolveCaps: (uid, storedTier) => {
        const tier: Tier =
          typeof storedTier === "string" && (RECEIPT_TIERS as readonly string[]).includes(storedTier)
            ? (storedTier as Tier)
            : "free"
        const baseCaps = getQuotaCaps(tier)
        const uatMonthly = resolveUatMonthlyCapCents(uid, tier)
        return {
          tier,
          caps: uatMonthly !== null ? { ...baseCaps, monthlyCents: uatMonthly } : baseCaps,
        }
      },
      fitsWithinCaps,
      onOverCap: ({ userId: uid, costCents: cents }) => {
        if (preBuildCapCheck()) {
          console.warn(
            `[api/wallet/debit] over cap, server turn receipt recorded as capped (WALLET_DEBIT_SOURCE=flat_strict) user=${uid} costCents=${cents}`,
          )
        }
      },
    })

    const after = await getQuotaStatus(userId, applied.tier)
    return receiptRespond(200, {
      costCents: applied.costCents,
      deducted: applied.deducted,
      source: applied.source,
      capped: applied.capped,
      duplicate: applied.duplicate,
      receipt: "server",
      messageId,
      sessionId,
      balanceCents: after.walletBalanceCents,
      quota: after,
    })
  } catch (error) {
    if (error instanceof ReceiptOwnerConflictError) {
      return receiptRespond(409, { error: "Turn receipt belongs to a different account", code: "receipt_owner_conflict" })
    }
    throw error
  }
}

async function handleBrowserRefreshOnlyPost(request: NextRequest, userId: string) {
  let messageId: string | null = null
  try {
    const raw = Buffer.from(await request.arrayBuffer())
    if (raw.length > 0 && raw.length <= SERVER_TURN_RECEIPTS_MAX_BODY_BYTES) {
      const parsed = JSON.parse(raw.toString("utf8")) as Record<string, unknown>
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        const msgField = readPairedStringField(parsed, "messageId", "message_id")
        if (msgField.ok) messageId = msgField.value
      }
    }
  } catch {
    messageId = null
  }

  const tier = await getServerTier(userId)
  const quota = await getQuotaStatus(userId, tier)

  if (!messageId || !WIDE_TOKEN_USAGE_MESSAGE_ID_RE.test(messageId)) {
    const capped = isBuildBlockedByQuota(quota, { strict: isStudioBuildQuotaStrictEnabled() })
    return receiptRespond(200, {
      costCents: 0,
      deducted: false,
      source: "plan",
      capped,
      refreshOnly: true,
      receiptRequired: false,
      receiptFound: false,
      blocked: false,
      balanceCents: quota.walletBalanceCents,
      quota,
    })
  }

  const existing = await prisma.walletTransaction.findUnique({
    where: { sourceRef: `token_usage:${messageId}` },
    select: { id: true, userId: true, amountCents: true, balanceAfterCents: true, metadata: true },
  })
  if (!existing || existing.userId !== userId) {
    return receiptRespond(409, {
      error: "Server turn receipt missing",
      code: "missing_turn_receipt",
      refreshOnly: true,
      receiptFound: false,
      blocked: true,
      balanceCents: quota.walletBalanceCents,
      quota,
    })
  }

  const meta =
    existing.metadata && typeof existing.metadata === "object" && !Array.isArray(existing.metadata)
      ? (existing.metadata as Record<string, unknown>)
      : null
  const isTopup = meta?.source === "topup"
  return receiptRespond(200, {
    costCents: existing.amountCents,
    deducted: isTopup,
    source: isTopup ? "topup" : "plan",
    capped: Boolean(meta?.capped),
    refreshOnly: true,
    receiptFound: true,
    blocked: false,
    balanceCents: quota.walletBalanceCents,
    quota,
  })
}

export async function POST(request: NextRequest) {
  try {
    if (isServerTurnReceiptsEnabled()) {
      const sigPair = readReceiptSignaturePair(request)
      if (sigPair.kind === "invalid") {
        return receiptRespond(401, { error: "invalid_signature" })
      }
      if (sigPair.kind === "present") {
        return await handleServerTurnReceiptPost(request, sigPair)
      }
      const session = await getServerSession(authOptions)
      if (!session?.user?.id) {
        return receiptRespond(401, { error: "Unauthorized" })
      }
      return await handleBrowserRefreshOnlyPost(request, session.user.id)
    }

    const session = await getServerSession(authOptions)
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const userId = session.user.id
    // BILLING-F4F6: WALLET_DEBIT_SOURCE=router: the server meter is the only debit source; the browser-reported amount is ignored and nothing is recorded.
    if (!flatDebitEnabled()) return NextResponse.json({ costCents: 0, deducted: false, source: "router", capped: false, ignoredClientAmount: true }) // BILLING-F4F6
    // Security: tier comes from the database, never from the (client-influenced) session.
    const tier = await getServerTier(session.user.id)

    const { messageId, tokens, actionType } = await request.json()

    if (!messageId || typeof messageId !== "string") {
      return NextResponse.json({ error: "messageId is required" }, { status: 400 })
    }
    if (!tokens || typeof tokens !== "number" || tokens <= 0) {
      return NextResponse.json({ error: "tokens must be a positive number" }, { status: 400 })
    }

    const costCents = tokensToUsdCents(tokens)

    // Pre-charge snapshot: tells us caps, what's already spent this period, and
    // the prepaid reserve available for overflow.
    const before = await getQuotaStatus(userId, tier)

    if (costCents === 0) {
      return NextResponse.json({
        costCents: 0,
        deducted: false,
        source: "plan",
        capped: false,
        balanceCents: before.walletBalanceCents,
        quota: before,
      })
    }

    const sourceRef = `token_usage:${messageId}`
    let source: "plan" | "topup" = "plan"
    let deducted = false
    let capped = false

    if (fitsWithinCaps(before.caps, before.spent, costCents)) {
      // Within plan caps -> included. Record usage, don't touch the wallet.
      await recordPlanUsage({
        userId,
        amountCents: costCents,
        tokens,
        sourceRef,
        metadata: { messageId, tokens, actionType: actionType ?? null, costCents, source: "plan" },
      })
    } else {
      // Over a cap -> draw from the prepaid overflow reserve.
      try {
        await debitWallet({
          userId,
          amountCents: costCents,
          reason: "token_usage",
          sourceRef,
          tokens,
          metadata: { messageId, tokens, actionType: actionType ?? null, costCents, source: "topup" },
        })
        source = "topup"
        deducted = true
      } catch (error) {
        if (error instanceof InsufficientFundsError) {
          if (preBuildCapCheck()) console.warn(`[api/wallet/debit] over cap, debit recorded as capped (WALLET_DEBIT_SOURCE=flat_strict) user=${userId} costCents=${costCents}`) // BILLING-F4F6: B3, the post-turn debit always lands
          // Director already completed this turn — never lose the accounting.
          // Record it against the plan and flag `capped` so the UI blocks the
          // NEXT send until the period resets or the user tops up.
          await recordPlanUsage({
            userId,
            amountCents: costCents,
            tokens,
            sourceRef,
            metadata: {
              messageId,
              tokens,
              actionType: actionType ?? null,
              costCents,
              source: "plan",
              capped: true,
            },
          })
          capped = true
        } else {
          throw error
        }
      }
    }

    const after = await getQuotaStatus(userId, tier)

    return NextResponse.json({
      costCents,
      deducted,
      source,
      capped,
      balanceCents: after.walletBalanceCents,
      quota: after,
    })
  } catch (error) {
    console.error("[api/wallet/debit] Error:", error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}
