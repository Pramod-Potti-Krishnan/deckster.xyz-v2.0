import { ServiceUrlConfigError } from '@/lib/service-url'
import { NextResponse } from 'next/server'
import { getKgBaseUrl, requireKgEntitled } from '@/lib/kg-proxy'
import { buildKgResearcherRequest, isResearcherHeaderUidRoutesEnabled } from '@/lib/researcher-header-uid-routes'

export async function GET() {
  const gate = await requireKgEntitled()
  if (gate.error) return gate.error

  try {
    const kgBaseUrl = getKgBaseUrl()
    const upstream = buildKgResearcherRequest(kgBaseUrl, 'stats', gate.userId, { Accept: 'application/json' })
    if (upstream.error) return upstream.error
    const resp = await fetch(upstream.url, { headers: upstream.headers, ...upstream.options })
    if (resp.status === 404) {
      return NextResponse.json(
        { error: 'Knowledge Graph is not activated on the backend yet', service_unavailable: true },
        { status: 503 }
      )
    }
    if (!resp.ok) {
      return NextResponse.json({ error: 'Failed to fetch KG stats' }, { status: resp.status })
    }
    return NextResponse.json(await resp.json())
  } catch (e) {
    if (e instanceof ServiceUrlConfigError) return NextResponse.json({ error: e.message, code: e.code, service_unavailable: true }, { status: 503 })
    console.error('[KG Proxy] Stats error:', isResearcherHeaderUidRoutesEnabled() ? 'upstream_failure' : e)
    return NextResponse.json(
      { error: 'Knowledge graph service is temporarily unavailable', service_unavailable: true },
      { status: 503 }
    )
  }
}
