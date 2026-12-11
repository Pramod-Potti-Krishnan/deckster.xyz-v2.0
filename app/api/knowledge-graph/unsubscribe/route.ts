import { ServiceUrlConfigError } from '@/lib/service-url'
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth-options'
import { getKgBaseUrl, kgHeaders } from '@/lib/kg-proxy'
import { buildKgResearcherRequest, isStudioKgConsentMeTwinsEnabled } from '@/lib/researcher-header-uid-routes' // KG-CONSENT-ME-TWINS

/**
 * Pause the knowledge graph for this user (KG v2 P0).
 *
 * Durable, non-destructive: sets cross_session_enabled=false on the
 * Researcher so neither retrieval nor consolidation engages, while all
 * accumulated graph data is preserved. Purge remains the destructive path.
 */
export async function POST() {
  const session = await getServerSession(authOptions)
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  const meTwins = isStudioKgConsentMeTwinsEnabled() // KG-CONSENT-ME-TWINS

  try {
    const kgBaseUrl = getKgBaseUrl()
    const upstream = meTwins ? buildKgResearcherRequest(kgBaseUrl, 'unsubscribe', session.user.id, { 'Content-Type': 'application/json' }) : null // KG-CONSENT-ME-TWINS
    if (upstream?.error) return upstream.error // KG-CONSENT-ME-TWINS
    const resp = await fetch(upstream ? upstream.url : `${kgBaseUrl}/api/v1/kg/unsubscribe`, { // KG-CONSENT-ME-TWINS
      method: 'POST',
      headers: upstream ? upstream.headers : kgHeaders({ 'Content-Type': 'application/json' }), // KG-CONSENT-ME-TWINS
      ...(upstream?.options ?? {}), // KG-CONSENT-ME-TWINS
      body: JSON.stringify(meTwins ? {} : { user_id: session.user.id }), // KG-CONSENT-ME-TWINS
    })

    if (resp.status === 404) {
      return NextResponse.json(
        {
          error: 'Knowledge Graph is not activated on the backend yet',
          service_unavailable: true,
        },
        { status: 503 }
      )
    }

    if (!resp.ok) {
      const body = meTwins ? 'upstream_failure' : await resp.text() // KG-CONSENT-ME-TWINS
      console.error('[KG Proxy] Unsubscribe error:', resp.status, body)
      return NextResponse.json(
        { error: 'Failed to pause knowledge graph' },
        { status: resp.status }
      )
    }

    return NextResponse.json(await resp.json())
  } catch (e) {
    if (e instanceof ServiceUrlConfigError) return NextResponse.json({ error: e.message, code: e.code, service_unavailable: true }, { status: 503 })
    console.error('[KG Proxy] Unsubscribe network error:', meTwins ? 'upstream_network_failure' : e) // KG-CONSENT-ME-TWINS
    return NextResponse.json(
      {
        error: 'Knowledge graph service is temporarily unavailable',
        service_unavailable: true,
      },
      { status: 503 }
    )
  }
}
