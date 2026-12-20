import { relayTemplatesLive } from '@/lib/studio-templates-live-relay'

export const dynamic = 'force-dynamic'

// POST /api/templates/previews/draw-missing -> Director POST .../templates/previews/draw-missing (202 {queued: n}): "Draw the previews". No body is forwarded.
export async function POST() {
  return relayTemplatesLive({ method: 'POST', path: 'templates/previews/draw-missing' })
}
