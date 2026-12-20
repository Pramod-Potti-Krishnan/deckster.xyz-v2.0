import { NextRequest } from 'next/server'
import { badRequest, relayTemplatesLive } from '@/lib/studio-templates-live-relay'

export const dynamic = 'force-dynamic'

// GET /api/templates/typical-time?slides=N -> Director GET .../templates/typical-time?slides=N ({minutes_low, minutes_high, samples} or {samples: 0}). NEXT_PUBLIC_STUDIO_TEMPLATES_LIVE; see lib/studio-templates-live-relay.ts.
export async function GET(req: NextRequest) {
  const raw = req.nextUrl.searchParams.get('slides') ?? ''
  const slides = /^[0-9]{1,4}$/.test(raw) ? Number(raw) : 0
  if (slides < 1 || slides > 1000) return badRequest('slides must be a whole number from 1 to 1000')
  return relayTemplatesLive({ method: 'GET', path: `templates/typical-time?slides=${slides}` })
}
