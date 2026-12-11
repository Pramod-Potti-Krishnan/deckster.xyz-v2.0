import { ServiceUrlConfigError } from '@/lib/service-url'
import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getKgBaseUrl, kgHeaders, requireKgEntitled } from '@/lib/kg-proxy'
import { requireApprovedUser } from '@/lib/api-hardening'
import { buildKgResearcherRequest, isStudioKgConsentMeTwinsEnabled } from '@/lib/researcher-header-uid-routes' // KG-CONSENT-ME-TWINS

export const maxDuration = 300

const BACKFILL_BATCH_SIZE = 3

/**
 * "Import my past sessions" (KG v2 P3, D-KG7).
 *
 * Asks the Researcher to consolidate the user's past research-bearing sessions
 * into their knowledge graph. The consolidator is idempotent per session, so
 * re-runs are safe no-ops.
 *
 * Session-id coverage (review finding 7): a chat's research can be keyed under
 * two different ids —
 *   - uploads/chunks under `ChatSession.geminiStoreId` (the Researcher session
 *     minted when the first file was uploaded), and
 *   - web/deep-research artifacts under `ChatSession.id` (Director keys
 *     `researcher_context` by the frontend session id it connects with).
 * A web-research-only session has no `geminiStoreId`, so filtering on it (the
 * old behavior) missed those. We now send the UNION of both ids across
 * research-bearing sessions. We deliberately exclude pure drafts so we don't
 * consolidate-and-mark empty sessions (which would pre-empt a later real
 * consolidation of that id).
 */
export async function POST(request: Request) {
  // STUDIO_API_HARDENING_V1_ENABLED (server, default off): approved users only, read from the DB. Off, this returns null and nothing changes.
  const notApproved = await requireApprovedUser()
  if (notApproved) return notApproved
  const gate = await requireKgEntitled()
  if (gate.error) return gate.error
  const userId = gate.userId

  const chatSessions = await prisma.chatSession.findMany({
    where: {
      userId,
      NOT: { status: 'deleted' },
      // Research-bearing AND output-producing signals only: uploaded a file,
      // reached a strawman, or produced a deck. We intentionally do NOT
      // include a bare `currentStage >= 3` (review round 2, finding 3): that
      // catches in-progress sessions that may have no material yet, which the
      // consolidator would consolidate empty. (The consolidator now also
      // refuses to mark empty sessions, so this is defense-in-depth.)
      OR: [
        { geminiStoreId: { not: null } },
        { strawmanPresentationId: { not: null } },
        { finalPresentationId: { not: null } },
      ],
    },
    select: { id: true, geminiStoreId: true },
    orderBy: { updatedAt: 'desc' },
    take: 40,
  })

  const idSet = new Set<string>()
  for (const s of chatSessions) {
    if (s.id) idSet.add(s.id)
    if (s.geminiStoreId && s.geminiStoreId.trim()) idSet.add(s.geminiStoreId)
  }
  const allSessionIds = Array.from(idSet).slice(0, 50) // backend cap overall
  const requestedCursor = Number(new URL(request.url).searchParams.get('cursor') ?? 0)
  const cursor = Number.isInteger(requestedCursor) && requestedCursor >= 0
    ? Math.min(requestedCursor, allSessionIds.length)
    : 0
  // Keep each Vercel invocation bounded. The browser advances the cursor and
  // aggregates results, rather than holding one function open for 50 serial
  // LLM calls.
  const sessionIds = allSessionIds.slice(cursor, cursor + BACKFILL_BATCH_SIZE)
  const nextCursor = cursor + sessionIds.length < allSessionIds.length
    ? cursor + sessionIds.length
    : null

  if (sessionIds.length === 0) {
    return NextResponse.json({
      user_id: userId,
      sessions_processed: 0,
      sessions_completed: 0,
      sessions_retryable: 0,
      sessions_already_consolidated: 0,
      entities_created: 0,
      entities_merged: 0,
      results: [],
      no_sessions_found: true,
      next_cursor: null,
      total_candidates: allSessionIds.length,
    })
  }

  const meTwins = isStudioKgConsentMeTwinsEnabled() // KG-CONSENT-ME-TWINS
  try {
    const kgBaseUrl = getKgBaseUrl()
    const upstream = meTwins ? buildKgResearcherRequest(kgBaseUrl, 'backfill', userId, { 'Content-Type': 'application/json' }) : null // KG-CONSENT-ME-TWINS
    if (upstream?.error) return upstream.error // KG-CONSENT-ME-TWINS
    const resp = await fetch(upstream ? upstream.url : `${kgBaseUrl}/api/v1/kg/backfill`, { // KG-CONSENT-ME-TWINS
      method: 'POST',
      headers: upstream ? upstream.headers : kgHeaders({ 'Content-Type': 'application/json' }), // KG-CONSENT-ME-TWINS
      ...(upstream?.options ?? {}), // KG-CONSENT-ME-TWINS
      body: JSON.stringify(meTwins ? { session_ids: sessionIds } : { user_id: userId, session_ids: sessionIds }), // KG-CONSENT-ME-TWINS
    })
    if (resp.status === 404) {
      return NextResponse.json(
        { error: 'Knowledge Graph is not activated on the backend yet', service_unavailable: true },
        { status: 503 }
      )
    }
    if (!resp.ok) {
      const body = meTwins ? 'upstream_failure' : await resp.text() // KG-CONSENT-ME-TWINS
      console.error('[KG Proxy] Backfill error:', resp.status, body)
      return NextResponse.json({ error: 'Backfill failed' }, { status: resp.status })
    }
    return NextResponse.json({
      ...(await resp.json()),
      next_cursor: nextCursor,
      total_candidates: allSessionIds.length,
    })
  } catch (e) {
    if (e instanceof ServiceUrlConfigError) return NextResponse.json({ error: e.message, code: e.code, service_unavailable: true }, { status: 503 })
    console.error('[KG Proxy] Backfill network error:', meTwins ? 'upstream_network_failure' : e) // KG-CONSENT-ME-TWINS
    return NextResponse.json(
      { error: 'Knowledge graph service is temporarily unavailable', service_unavailable: true },
      { status: 503 }
    )
  }
}
