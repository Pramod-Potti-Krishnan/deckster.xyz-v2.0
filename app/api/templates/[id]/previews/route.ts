import { NextRequest } from 'next/server'
import { SAFE_ID, badRequest, relayTemplatesLive } from '@/lib/studio-templates-live-relay'

export const dynamic = 'force-dynamic'

type Context = { params: Promise<{ id: string }> }

// GET /api/templates/{id}/previews -> Director GET .../templates/{id}/previews ({status, slides: [{n, design: {t, l}, original?: {t, l}}]}, signed URLs valid for one hour).
export async function GET(_req: NextRequest, { params }: Context) {
  const { id } = await params
  if (!SAFE_ID.test(id)) return badRequest('invalid template id')
  return relayTemplatesLive({ method: 'GET', path: `templates/${encodeURIComponent(id)}/previews` })
}

// POST /api/templates/{id}/previews -> Director POST .../templates/{id}/previews (202 {status: "drawing"}): draw, or draw again. No body is forwarded.
export async function POST(_req: NextRequest, { params }: Context) {
  const { id } = await params
  if (!SAFE_ID.test(id)) return badRequest('invalid template id')
  return relayTemplatesLive({ method: 'POST', path: `templates/${encodeURIComponent(id)}/previews` })
}
