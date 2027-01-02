/**
 * Server-side helpers for the /api/knowledge-graph/* proxy routes (KG v2 P0).
 *
 * Server-only: reads KNOWLEDGE_API_KEY. Never import from client components.
 */

import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth-options'
import { prisma } from '@/lib/prisma'
import { getUserSubscription } from '@/lib/stripe/stripe-utils'
import { isKgEntitled } from '@/lib/kg-entitlement'
import { requireApprovedUser } from '@/lib/api-hardening'
import { isStudioAccountGuardsEnabled } from '@/lib/studio-account-guards'
import { inspectServiceUrl, requireServiceUrl } from '@/lib/service-url'

const kgUrlCandidates = () => [
  { name: 'KNOWLEDGE_SERVICE_URL', value: process.env.KNOWLEDGE_SERVICE_URL },
]

/** @deprecated Import-safe compatibility only; requests must use getKgBaseUrl(). */
export const KG_BASE = inspectServiceUrl('Knowledge Service', kgUrlCandidates()).url ?? ''

/** Resolve inside an authenticated action, before constructing the request URL. */
export function getKgBaseUrl(): string {
  return requireServiceUrl('Knowledge Service', kgUrlCandidates())
}

/**
 * Server-side auth + paid-entitlement gate for KG proxy routes.
 *
 * The KG tier gate lives in the frontend/billing layer — the Researcher
 * backend does not check subscription tier. Without a SERVER-side check, a
 * free account could call these routes directly (bypassing the client UI
 * gate) and self-grant KG via `POST /subscribe` (review finding 1). So every
 * entitlement-requiring proxy calls this first.
 *
 * Entitlement is read LIVE from Prisma, not from the session JWT: the JWT's
 * tier/subscription snapshot is refreshed only at sign-in (30-day token), so
 * a cancelled/downgraded subscriber would otherwise keep KG access until
 * re-login (review round 2, finding 1). The live `User.tier` + active
 * subscription are the source of truth.
 *
 * Returns `{ userId }` when the caller is authenticated AND KG-entitled, or a
 * ready-to-return `NextResponse` (401/403) otherwise.
 */
export interface RequireKgEntitledOptions {
  /**
   * Server-only removal intent (Piece 167 R2): allows a withdrawn user to finish
   * disconnecting/removing/pausing their own sources by skipping ONLY Piece 167's
   * approval check while keeping auth, ownership, entitlement, and service checks.
   * Must NEVER be populated from request body, query params, or headers.
   */
  allowUnapprovedForRemoval?: boolean
}

export async function requireKgEntitled(
  options?: RequireKgEntitledOptions,
): Promise<
  { userId: string; error?: undefined } | { userId?: undefined; error: NextResponse }
> {
  if (isStudioAccountGuardsEnabled() && options?.allowUnapprovedForRemoval !== true) {
    const notApproved = await requireApprovedUser()
    if (notApproved) return { error: notApproved }
  }
  const session = await getServerSession(authOptions)
  if (!session?.user?.id) {
    return { error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) }
  }

  const userId = session.user.id
  let liveTier: string | null | undefined
  let subscription: { status?: string | null; tier?: string | null } | null
  try {
    const [dbUser, sub] = await Promise.all([
      prisma.user.findUnique({ where: { id: userId }, select: { tier: true } }),
      getUserSubscription(userId), // active/trialing only, live
    ])
    liveTier = dbUser?.tier
    subscription = sub
  } catch (e) {
    // Fail closed: if we can't verify entitlement, deny rather than trust a
    // stale token.
    console.error('[KG Proxy] entitlement lookup failed:', e)
    return {
      error: NextResponse.json(
        { error: 'Could not verify entitlement' },
        { status: 503 }
      ),
    }
  }

  if (!isKgEntitled(liveTier, subscription)) {
    return {
      error: NextResponse.json(
        { error: 'Knowledge Graph requires a Pro plan or above' },
        { status: 403 }
      ),
    }
  }
  return { userId }
}

/**
 * Headers for Researcher KG calls. Attaches X-API-Key when the deployment
 * has KNOWLEDGE_API_KEY set (the Researcher's KG router requires it when
 * configured; without the env var both sides run in open dev mode).
 */
export function kgHeaders(extra?: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = { ...extra }
  const apiKey = process.env.KNOWLEDGE_API_KEY
  if (apiKey) headers['X-API-Key'] = apiKey
  return headers
}
