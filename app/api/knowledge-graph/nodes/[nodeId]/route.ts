import { ServiceUrlConfigError } from '@/lib/service-url'
import { getKgBaseUrl, requireKgEntitled } from '@/lib/kg-proxy'
import { NextResponse } from 'next/server'
import { buildKgResearcherRequest, isResearcherHeaderUidRoutesEnabled } from '@/lib/researcher-header-uid-routes'

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ nodeId: string }> }
) {
  const gate = await requireKgEntitled()
  if (gate.error) return gate.error

  const { nodeId } = await params

  try {
    const kgBaseUrl = getKgBaseUrl()
    const upstream = buildKgResearcherRequest(kgBaseUrl, { nodeId }, gate.userId, { Accept: 'application/json' })
    if (upstream.error) return upstream.error
    const resp = await fetch(upstream.url, { headers: upstream.headers, ...upstream.options })
    if (!resp.ok) {
      return NextResponse.json({ error: 'Failed to fetch node detail' }, { status: resp.status })
    }
    return NextResponse.json(await resp.json())
  } catch (e) {
    if (e instanceof ServiceUrlConfigError) return NextResponse.json({ error: e.message, code: e.code, service_unavailable: true }, { status: 503 })
    console.error('[KG Proxy] Node detail error:', isResearcherHeaderUidRoutesEnabled() ? 'upstream_failure' : e)
    return NextResponse.json(
      { error: 'Knowledge graph service is temporarily unavailable', service_unavailable: true },
      { status: 503 }
    )
  }
}
