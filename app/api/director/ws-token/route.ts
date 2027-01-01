import { createHmac } from 'crypto'
import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'

import { authOptions } from '@/lib/auth-options'
import { isKgEntitled } from '@/lib/kg-entitlement'
import { prisma } from '@/lib/prisma'
import { isWsBqClaimEnabled } from '@/lib/quota/build-quota'
import { mintBuildQuotaClaim } from '@/lib/quota/build-quota-claim'
import { getUserSubscription } from '@/lib/stripe/stripe-utils'
import { requireApprovedUser } from '@/lib/api-hardening'
import { mintResearcherSessionToken, researcherSessionTokenSecret } from '@/lib/researcher-session-token' // D16-OWNER-PROOF
import { isStudioDirectorRestSignAllEnabled, requireDbVerifiedSessionUserId } from '@/lib/studio-director-rest-sign'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const TOKEN_TTL_SECONDS = 15 * 60

function base64UrlJson(value: Record<string, unknown>): string {
  return Buffer.from(JSON.stringify(value), 'utf8').toString('base64url')
}

/**
 * Mint a short-lived, session-bound identity token for the public Director
 * WebSocket. The browser cannot authenticate a cross-origin WebSocket with the
 * NextAuth cookie directly, so the server signs the already-authenticated user
 * id and a live KG entitlement snapshot for Director to verify.
 */
export async function GET(request: NextRequest) {
  // STUDIO_API_HARDENING_V1_ENABLED (server, default off): approved users only, read from the DB. Off, this returns null and nothing changes.
  const notApproved = await requireApprovedUser()
  if (notApproved) return notApproved
  const session = await getServerSession(authOptions)
  const signedMode = isStudioDirectorRestSignAllEnabled()
  let verifiedUserId: string | null = null
  if (signedMode) {
    const verified = await requireDbVerifiedSessionUserId({
      sessionUser: async () => session?.user as { id?: string | null; email?: string | null } | undefined,
    })
    if (!verified.ok) {
      return NextResponse.json(
        { error: verified.status === 401 ? 'Unauthorized' : 'Could not verify account identity' },
        { status: verified.status },
      )
    }
    verifiedUserId = verified.userId
  } else if (!session?.user?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  const userId = verifiedUserId ?? session!.user.id

  const sessionId = request.nextUrl.searchParams.get('session_id')?.trim()
  if (!sessionId) {
    return NextResponse.json({ error: 'session_id is required' }, { status: 400 })
  }

  const secret = process.env.DIRECTOR_WS_AUTH_SECRET
  if (!secret) {
    if (signedMode) {
      return NextResponse.json(
        { error: 'Director authentication unavailable', code: 'director_signing_unavailable' },
        { status: 503 },
      )
    }
    // Legacy environments keep working while KG is disabled. Director fails
    // closed if KG_ENABLED=true without this same secret configured.
    return NextResponse.json({ auth_enabled: false, auth_token: null })
  }

  // Existing session ids must belong to the authenticated user. Director's
  // live connection registry is keyed by session id, so signing an arbitrary
  // other user's id would otherwise let an attacker disconnect that user's
  // socket even though Director derives the data identity from `sub`.
  let canMintResearcherProof = false // D16-OWNER-PROOF
  try {
    const existingSession = await prisma.chatSession.findUnique({
      where: { id: sessionId },
      select: { userId: true, status: true },
    })
    canMintResearcherProof = Boolean(existingSession && existingSession.userId === userId && existingSession.status !== 'deleted') // D16-OWNER-PROOF
    if (existingSession && existingSession.userId !== userId) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }
    if (existingSession?.status === 'deleted') {
      return NextResponse.json({ error: 'Session is deleted' }, { status: 410 })
    }
  } catch (error) {
    console.error('[Director WS Auth] session ownership lookup failed:', error)
    return NextResponse.json(
      { error: 'Could not verify session ownership' },
      { status: 503 },
    )
  }

  let kgEntitled = false
  try {
    const [dbUser, subscription] = await Promise.all([
      prisma.user.findUnique({
        where: { id: userId },
        select: { tier: true },
      }),
      getUserSubscription(userId),
    ])
    kgEntitled = isKgEntitled(dbUser?.tier, subscription)
  } catch (error) {
    // Identity authentication remains available even if billing lookup is
    // degraded, but KG access fails closed in the signed claim.
    console.error('[Director WS Auth] live KG entitlement lookup failed:', error)
  }

  // Signed build-quota claim (contract F-quota-bq-claim v1). Dark: only minted
  // when DECKSTER_WS_BQ_CLAIM_ENABLED=true; off leaves the payload and this
  // response exactly as they were. It is computed from the live database by
  // user id alone; the session JWT's tier / approved / wallet are
  // client-writable and are never read for it. A lookup failure never fails
  // the mint: it becomes ok:null and Director decides whether to retry.
  const bq = isWsBqClaimEnabled()
    ? await (verifiedUserId ? mintBuildQuotaClaim(verifiedUserId) : mintBuildQuotaClaim(session!.user.id))
    : null

  const now = Math.floor(Date.now() / 1000)
  const payload = base64UrlJson({
    sub: userId,
    sid: sessionId,
    iat: now,
    exp: now + TOKEN_TTL_SECONDS,
    kg_entitled: kgEntitled,
    ...(bq ? { bq } : {}),
  })
  const signature = createHmac('sha256', secret).update(payload).digest('base64url')

  let researcherToken: string | undefined // D16-OWNER-PROOF
  if (process.env.STUDIO_RESEARCHER_OWNER_PROOF_ENABLED === 'true' && canMintResearcherProof) { // D16-OWNER-PROOF
    try { // D16-OWNER-PROOF
      const researcherSecret = researcherSessionTokenSecret() // D16-OWNER-PROOF
      if (researcherSecret) { // D16-OWNER-PROOF
        researcherToken = mintResearcherSessionToken({ // D16-OWNER-PROOF
          secret: researcherSecret, // D16-OWNER-PROOF
          sessionId, // D16-OWNER-PROOF
          userId, // D16-OWNER-PROOF
          ttlSeconds: TOKEN_TTL_SECONDS, // D16-OWNER-PROOF
          nowSeconds: now, // D16-OWNER-PROOF
        })?.token // D16-OWNER-PROOF
      } // D16-OWNER-PROOF
    } catch { // D16-OWNER-PROOF
      // Researcher proof is optional. Director authentication still succeeds. // D16-OWNER-PROOF
    } // D16-OWNER-PROOF
  } // D16-OWNER-PROOF
  return NextResponse.json({
    auth_enabled: true,
    auth_token: `${payload}.${signature}`,
    expires_in: TOKEN_TTL_SECONDS,
    // Tells the browser a claim rides in this token, so it re-mints on
    // redeem / top-up / checkout. Absent with the flag off.
    ...(bq ? { bq_claim: true } : {}),
    ...(researcherToken ? { researcher_session_token: researcherToken } : {}), // D16-OWNER-PROOF
  })
}
