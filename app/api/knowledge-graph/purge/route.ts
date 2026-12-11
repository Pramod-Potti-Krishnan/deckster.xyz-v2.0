import { ServiceUrlConfigError } from '@/lib/service-url'
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth-options'
import { getKgBaseUrl } from '@/lib/kg-proxy'
import { buildKgResearcherRequest, isResearcherHeaderUidRoutesEnabled, isStudioKgConsentMeTwinsEnabled } from '@/lib/researcher-header-uid-routes' // KG-CONSENT-ME-TWINS

export async function DELETE() {
  const session = await getServerSession(authOptions)
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const kgBaseUrl = getKgBaseUrl()
    const upstream = buildKgResearcherRequest(kgBaseUrl, 'purge', session.user.id)
    if (upstream.error) return upstream.error
    const resp = await fetch(upstream.url, {
      method: 'DELETE',
      headers: upstream.headers,
      ...upstream.options,
    })

    if (resp.status === 404) {
      // KG router not mounted — never claim a deletion happened when the
      // backend could not perform one.
      return NextResponse.json(
        {
          error: 'Knowledge Graph is not activated on the backend yet',
          service_unavailable: true,
        },
        { status: 503 }
      )
    }

    if (!resp.ok) {
      const body = (isResearcherHeaderUidRoutesEnabled() || isStudioKgConsentMeTwinsEnabled()) ? 'upstream_failure' : await resp.text() // KG-CONSENT-ME-TWINS
      console.error('[KG Proxy] Purge error:', resp.status, body)
      return NextResponse.json(
        { error: 'Failed to delete knowledge graph' },
        { status: resp.status }
      )
    }

    return NextResponse.json(await resp.json())
  } catch (e) {
    if (e instanceof ServiceUrlConfigError) return NextResponse.json({ error: e.message, code: e.code, service_unavailable: true }, { status: 503 })
    console.error('[KG Proxy] Purge network error:', isStudioKgConsentMeTwinsEnabled() ? 'upstream_network_failure' : isResearcherHeaderUidRoutesEnabled() ? 'upstream_failure' : e) // KG-CONSENT-ME-TWINS
    return NextResponse.json(
      {
        error: 'Knowledge graph service is temporarily unavailable',
        service_unavailable: true,
      },
      { status: 503 }
    )
  }
}
