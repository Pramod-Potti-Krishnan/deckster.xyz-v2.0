import { requireServiceUrl, ServiceUrlConfigError } from '@/lib/service-url'
import { directorRestSignRefusalBody, requireDirectorRestSignHeaders } from '@/lib/studio-director-rest-sign' // DIRECTOR-REST-SIGN
import { resolveDirectorUserId } from '@/lib/studio-director-rest-sign'
import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth-options'
import { HANDOFF_BODY_KEYS, isApiHardeningEnabled, pickAllowedKeys, requireApprovedUser, requireSessionOwner } from '@/lib/api-hardening'

// PL-70 STEP B2 START
import { prisma } from '@/lib/prisma'
import { getLayoutServiceBaseUrl } from '@/lib/publish/service-urls'
import { isDeckBindingAccountId, isDeckBindingPresentationId, isStudioDeckBindingsWriteEnabled, upsertDeckBinding } from '@/lib/studio-deck-bindings'
import { dbVerifiedSessionUserId } from '@/lib/studio-director-rest-sign'
import { viewerTicketPath } from '@/lib/studio-layout-viewer-ticket'
// PL-70 STEP B2 END
export const maxDuration = 60

function directorBaseUrl(): string {
  return requireServiceUrl('Director', [
    { name: 'DIRECTOR_API_URL', value: process.env.DIRECTOR_API_URL },
    { name: 'NEXT_PUBLIC_DIRECTOR_API_URL', value: process.env.NEXT_PUBLIC_DIRECTOR_API_URL },
  ], { stripTrailingSlash: true })
}

type SessionUser = {
  id?: string | null
  email?: string | null
}

// PL-70 STEP B2 START
async function bindHandoffBlank(data: unknown, sourceSessionId: string, userId: string, requestTitle: string): Promise<void> {
  if (!data || typeof data !== 'object' || !('status' in data) || data.status !== 'ready'
    || !('source_session_id' in data) || data.source_session_id !== sourceSessionId
    || !('new_session_id' in data) || !isDeckBindingPresentationId(data.new_session_id)
    || data.new_session_id === sourceSessionId || !isDeckBindingAccountId(userId)) return

  try {
    if (await dbVerifiedSessionUserId() !== userId) return
    const targetId = data.new_session_id
    const sourceWhere = { id: sourceSessionId, userId, status: { not: 'deleted' } }
    const source = await prisma.chatSession.findFirst({ where: sourceWhere, select: { blankPresentationId: true } })
    const presentationId = source?.blankPresentationId
    if (!isDeckBindingPresentationId(presentationId)) return

    // The legacy slot proposes a deck. Only Layout's positive edit-ownership
    // check can turn that candidate into a new durable handoff binding.
    const credential = process.env.LAYOUT_SERVICE_TOKEN
    if (!credential) return
    const ownership = await fetch(getLayoutServiceBaseUrl() + viewerTicketPath(presentationId, 'edit'), {
      method: 'POST',
      headers: { 'X-Layout-Service-Token': credential, 'X-Deckster-User-Id': userId },
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(5000),
    })
    if (!ownership.ok) return
    const ticket = await ownership.json()
    if (ticket?.scope !== 'edit' || typeof ticket.ticket !== 'string' || !ticket.ticket) return

    await prisma.$transaction(async tx => {
      const stillOwned = await tx.chatSession.findFirst({
        where: { ...sourceWhere, blankPresentationId: presentationId }, select: { id: true },
      })
      if (!stillOwned) return
      const foreignBinding = await tx.deckBinding.findFirst({
        where: { presentationId, userId: { not: userId } }, select: { id: true },
      })
      if (foreignBinding) return
      const existing = await tx.deckBinding.findUnique({
        where: { sessionId_slot: { sessionId: targetId, slot: 'blank' } }, select: { id: true },
      })
      if (existing) return

      // The Builder creates this same owned history row after receiving the
      // response. Its POST is idempotent, and we preserve any existing row.
      const title = requestTitle.length > 50 ? requestTitle.slice(0, 50) + '...' : requestTitle
      await tx.chatSession.upsert({
        where: { id: targetId, userId, status: { not: 'deleted' } },
        create: { id: targetId, userId, title, currentStage: 1, status: 'active' },
        update: {},
      })
      await upsertDeckBinding(tx, { sessionId: targetId, userId, slot: 'blank', presentationId, source: 'handoff' })
    }, { isolationLevel: 'Serializable' })
  } catch {
    console.warn('studio_deck_binding_handoff_failed')
  }
}

// PL-70 STEP B2 END
export async function POST(
  req: NextRequest,
  context: { params: Promise<{ sourceSessionId: string }> },
) {
  // STUDIO_API_HARDENING_V1_ENABLED (server, default off): approved users only, read from the DB. Off, this returns null and nothing changes.
  const notApproved = await requireApprovedUser()
  if (notApproved) return notApproved
  const session = await getServerSession(authOptions)
  const sessionUser = session?.user as SessionUser | undefined
  const userId = await resolveDirectorUserId(sessionUser?.id || sessionUser?.email)
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  let body: Record<string, unknown>
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
  }

  const pendingRequest = typeof body.pending_request === 'string'
    ? body.pending_request.trim()
    : ''
  const idempotencyKey = typeof body.idempotency_key === 'string'
    ? body.idempotency_key.trim()
    : ''
  if (!pendingRequest || !idempotencyKey) {
    return NextResponse.json(
      { error: 'pending_request and idempotency_key are required' },
      { status: 400 },
    )
  }

  const { sourceSessionId } = await context.params
  // STUDIO_API_HARDENING_V1_ENABLED (server, default off): only the owner of the source session may hand it off. Off, null.
  const notOwner = await requireSessionOwner(sessionUser?.id, sourceSessionId)
  if (notOwner) return notOwner
  const payload = {
    // Hardening on: only the keys the Studio sends are forwarded.
    ...(isApiHardeningEnabled() ? pickAllowedKeys(body, HANDOFF_BODY_KEYS) : body),
    // Never trust a browser-provided owner id. This must exactly match the id
    // used by the authenticated Director WebSocket session.
    user_id: userId,
    pending_request: pendingRequest,
    idempotency_key: idempotencyKey,
  }

  try {
    const signed = await requireDirectorRestSignHeaders(userId, 'POST', { path: `/api/sessions/${encodeURIComponent(sourceSessionId)}/handoff` })
    if (!signed.ok) return NextResponse.json(directorRestSignRefusalBody(signed), { status: signed.status })
    const response = await fetch(
      `${directorBaseUrl()}/api/sessions/${encodeURIComponent(sourceSessionId)}/handoff`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...signed.headers }, // DIRECTOR-REST-SIGN
        body: JSON.stringify(payload),
        cache: 'no-store',
      },
    )
    const text = await response.text()
    let data: unknown = {}
    if (text) {
      try {
        data = JSON.parse(text)
      } catch {
        data = { error: text }
      }
    }
    if (response.ok && isStudioDeckBindingsWriteEnabled()) await bindHandoffBlank(data, sourceSessionId, userId, body.pending_request as string) // PL-70 STEP B2
    return NextResponse.json(data, { status: response.status })
  } catch (error) {
    if (error instanceof ServiceUrlConfigError) return NextResponse.json({ error: error.message, code: error.code }, { status: 503 })
    return NextResponse.json(
      {
        error: 'director_unreachable',
        detail: error instanceof Error ? error.message : 'Director handoff failed',
      },
      { status: 502 },
    )
  }
}
