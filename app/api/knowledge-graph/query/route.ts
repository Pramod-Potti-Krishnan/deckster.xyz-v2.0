import { ServiceUrlConfigError } from '@/lib/service-url'
import { NextRequest, NextResponse } from 'next/server'
import { getKgBaseUrl, kgHeaders, requireKgEntitled } from '@/lib/kg-proxy'
import { studioKgAskBackendBody, studioKgAskCheck, studioKgAskOn } from '@/lib/studio-kg-ask'
import { requireApprovedUser } from '@/lib/api-hardening'
import { buildKgResearcherRequest, isStudioKgConsentMeTwinsEnabled } from '@/lib/researcher-header-uid-routes' // KG-CONSENT-ME-TWINS

// "Ask your second brain" (flag NEXT_PUBLIC_STUDIO_KG_ASK, default off): POST /api/v1/kg/query on the Researcher (KgQueryRequest -> KgQueryResponse, see lib/studio-kg-ask.ts).
// Same pattern as the other /api/knowledge-graph/* routes: the paid-entitlement gate first, KNOWLEDGE_SERVICE_URL, X-API-Key from KNOWLEDGE_API_KEY. The backend route is keyed by a
// user_id in the body, so that id is ALWAYS the signed-in person's own (from the session); the browser's body can only carry the question.
// With the flag off this route does not exist: 404 before anything else runs (no session read, no backend call).
// NEXT_PUBLIC_ is inlined at build time, so the rule is the build's. The Studio shell part of the rule is the page's (it only decides whether the box is drawn).
export async function POST(request: NextRequest) {
  // STUDIO_API_HARDENING_V1_ENABLED (server, default off): approved users only, read from the DB. Off, this returns null and nothing changes.
  const notApproved = await requireApprovedUser()
  if (notApproved) return notApproved
  if (process.env.NEXT_PUBLIC_STUDIO_KG_ASK !== 'true') {
    return NextResponse.json({ error: 'Not found' }, { status: 404 })
  }

  const gate = await requireKgEntitled()
  if (gate.error) return gate.error

  let body: { query?: unknown }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 })
  }
  const checked = studioKgAskCheck(body?.query)
  if (!checked.ok) {
    return NextResponse.json({ error: checked.message, code: checked.reason }, { status: 400 })
  }

  const meTwins = typeof isStudioKgConsentMeTwinsEnabled === 'function' && isStudioKgConsentMeTwinsEnabled() // KG-CONSENT-ME-TWINS
  try {
    const kgBaseUrl = getKgBaseUrl()
    const upstream = meTwins ? buildKgResearcherRequest(kgBaseUrl, 'query', gate.userId, { 'Content-Type': 'application/json' }) : null // KG-CONSENT-ME-TWINS
    if (upstream?.error) return upstream.error // KG-CONSENT-ME-TWINS
    const fullBody = studioKgAskBackendBody(gate.userId, checked.question) // KG-CONSENT-ME-TWINS
    const { user_id: _omittedUserId, ...meQueryBody } = fullBody // KG-CONSENT-ME-TWINS
    const resp = await fetch(upstream ? upstream.url : `${kgBaseUrl}/api/v1/kg/query`, { // KG-CONSENT-ME-TWINS
      method: 'POST',
      headers: upstream ? upstream.headers : kgHeaders({ 'Content-Type': 'application/json' }), // KG-CONSENT-ME-TWINS
      ...(upstream?.options ?? {}), // KG-CONSENT-ME-TWINS
      body: JSON.stringify(meTwins ? meQueryBody : fullBody), // KG-CONSENT-ME-TWINS
    })
    if (resp.status === 404) {
      // The Researcher mounts /kg/* only when RESEARCHER_KG_ENABLED is on.
      return NextResponse.json(
        { error: 'Knowledge Graph is not activated on the backend yet', service_unavailable: true },
        { status: 503 }
      )
    }
    if (!resp.ok) {
      return NextResponse.json({ error: 'Ask failed' }, { status: resp.status })
    }
    return NextResponse.json(await resp.json())
  } catch (e) {
    if (e instanceof ServiceUrlConfigError) return NextResponse.json({ error: e.message, code: e.code, service_unavailable: true }, { status: 503 })
    console.error('[KG Proxy] Ask error:', meTwins ? 'upstream_network_failure' : e) // KG-CONSENT-ME-TWINS
    return NextResponse.json(
      { error: 'Knowledge graph service is temporarily unavailable', service_unavailable: true },
      { status: 503 }
    )
  }
}
