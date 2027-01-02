// FRONTEND-1 (L-BILLING B3, PROGRAM-1 ruling). Pre-build cap check: the client calls GET /api/wallet/precheck before it sends a build or a turn.
// WALLET_DEBIT_SOURCE unset / "flat" / "router": always 200 { ok: true, checked: false } and nothing is read (today's behaviour: no refusal anywhere).
// "flat_strict": 402 { code: "wallet_capped" } when a 1-cent charge no longer fits the plan caps and the top-up balance is empty; otherwise 200 { ok: true, checked: true }.
import { NextRequest, NextResponse } from "next/server"
import { getServerSession } from "next-auth"
import { authOptions } from "@/lib/auth-options"
import { prisma } from "@/lib/prisma"
import { getServerTier } from "@/lib/quota/server-tier"
import { getQuotaStatus, fitsWithinCaps, isStudioBuildQuotaStrictEnabled } from "@/lib/quota/quota"
import { isBuildBlockedByQuota } from "@/lib/quota/build-quota"
import { preBuildCapCheck, preBuildRefused, CAPPED_STATUS, CAPPED_CODE } from "@/lib/billing/wallet-debit-source"

export const dynamic = "force-dynamic"

const NO_STORE_HEADERS = { "Cache-Control": "no-store" }
const WIDE_TOKEN_USAGE_MESSAGE_ID_RE = /^msg_[0-9a-f]{32}$/

function isServerTurnReceiptsEnabled(): boolean {
  try {
    return process.env.SERVER_TURN_RECEIPTS_ENABLED === "true"
  } catch {
    return false
  }
}

function readPrecheckSearchParams(request?: NextRequest): URLSearchParams | null {
  if (!request) return null
  if (request.nextUrl?.searchParams) return request.nextUrl.searchParams
  if (typeof request.url === "string" && request.url) {
    try {
      return new URL(request.url, "http://localhost").searchParams
    } catch {
      return null
    }
  }
  return null
}

export async function GET(request?: NextRequest) {
  const strict = isStudioBuildQuotaStrictEnabled()
  const session = await getServerSession(authOptions)
  if (!session?.user?.id) {
    return strict
      ? NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE_HEADERS })
      : NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }
  if (isServerTurnReceiptsEnabled()) {
    const sp = readPrecheckSearchParams(request)
    if (sp?.has("messageId")) {
      try {
        const receiptMessageId = (sp.get("messageId") ?? "").trim()
        const receiptRow = WIDE_TOKEN_USAGE_MESSAGE_ID_RE.test(receiptMessageId)
          ? await prisma.walletTransaction.findUnique({
              where: { sourceRef: `token_usage:${receiptMessageId}` },
              select: { userId: true },
            })
          : null
        if (!receiptRow || receiptRow.userId !== session.user.id) {
          return NextResponse.json(
            {
              error: "Server turn receipt missing",
              code: "missing_turn_receipt",
              ok: false,
              checked: true,
              blocked: true,
            },
            { status: 409, headers: NO_STORE_HEADERS },
          )
        }
      } catch (error) {
        console.error("[api/wallet/precheck] Error:", error)
        return NextResponse.json({ error: "Internal server error" }, { status: 500, headers: NO_STORE_HEADERS })
      }
    }
  }
  if (!preBuildCapCheck()) return NextResponse.json({ ok: true, checked: false }, { headers: { "Cache-Control": "no-store" } })
  try {
    // Tier from the database, never the session (#575).
    const quota = await getQuotaStatus(session.user.id, await getServerTier(session.user.id))
    if (strict) {
      if (isBuildBlockedByQuota(quota, { strict: true })) {
        return NextResponse.json(
          {
            error: "Plan credits and top-up balance are used up",
            code: CAPPED_CODE,
            capped: true,
            ok: false,
            checked: true,
            quota,
          },
          { status: CAPPED_STATUS, headers: NO_STORE_HEADERS },
        )
      }
      return NextResponse.json({ ok: true, checked: true }, { headers: NO_STORE_HEADERS })
    }
    if (preBuildRefused(true, fitsWithinCaps(quota.caps, quota.spent, 1), quota.walletBalanceCents)) {
      return NextResponse.json({ error: "Plan credits and top-up balance are used up", code: CAPPED_CODE, capped: true, quota }, { status: CAPPED_STATUS, headers: { "Cache-Control": "no-store" } })
    }
    return NextResponse.json({ ok: true, checked: true }, { headers: { "Cache-Control": "no-store" } })
  } catch (error) {
    console.error("[api/wallet/precheck] Error:", error)
    return strict
      ? NextResponse.json({ error: "Internal server error" }, { status: 500, headers: NO_STORE_HEADERS })
      : NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}
