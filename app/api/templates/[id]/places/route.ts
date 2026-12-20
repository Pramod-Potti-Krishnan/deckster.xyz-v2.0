import { NextRequest } from 'next/server'
import { SAFE_ID, badRequest, relayTemplatesLive } from '@/lib/studio-templates-live-relay'

export const dynamic = 'force-dynamic'

// GET /api/templates/{id}/places -> Director GET .../templates/{id}/places ({canvas, slides: [{n, places: [...]}]}); places: [] on a slide of a template with no index.
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (!SAFE_ID.test(id)) return badRequest('invalid template id')
  return relayTemplatesLive({ method: 'GET', path: `templates/${encodeURIComponent(id)}/places` })
}
