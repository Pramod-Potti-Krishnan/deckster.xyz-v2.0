import { NextRequest } from 'next/server'
import { MAX_BODY_BYTES, SAFE_ID, badRequest, notFound, relayTemplatesLive } from '@/lib/studio-templates-live-relay'
import { studioTemplatesLiveOn } from '@/lib/studio-templates-live'

export const dynamic = 'force-dynamic'

// PUT /api/templates/{id}/place-choices  body {choices: {"<slide n>": {"<place id>": "stay" | "leave"}}} -> Director PUT .../templates/{id}/place-choices ({choices}). Only {choices} is forwarded;
// Director's own 422 (a place that takes no choice) goes back with its status. The whole map is replaced on Director's side, so the caller sends every choice it holds.
export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!studioTemplatesLiveOn()) return notFound()
  const { id } = await params
  if (!SAFE_ID.test(id)) return badRequest('invalid template id')
  let payload: unknown
  try {
    const text = await req.text()
    if (text.length > MAX_BODY_BYTES) return badRequest('too large')
    payload = JSON.parse(text)
  } catch {
    return badRequest('invalid json')
  }
  const choices = payload && typeof payload === 'object' && !Array.isArray(payload) ? (payload as { choices?: unknown }).choices : undefined
  if (!choices || typeof choices !== 'object' || Array.isArray(choices) || Object.keys(payload as object).length !== 1) return badRequest('send {"choices": {...}}')
  return relayTemplatesLive({ method: 'PUT', path: `templates/${encodeURIComponent(id)}/place-choices`, body: { choices } })
}
