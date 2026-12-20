import { NextResponse } from 'next/server'

import { prisma } from '@/lib/prisma'
import { getLayoutServiceBaseUrl } from '@/lib/publish/service-urls'
import { dbVerifiedSessionUserId } from '@/lib/studio-director-rest-sign'
import { handleHideNames, type HideNamesDeps } from '@/lib/studio-knowledge-hide-names-server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const NO_STORE = { 'Cache-Control': 'no-store' }

const deps = (): HideNamesDeps => ({
  verifyUserId: () => dbVerifiedSessionUserId(),
  findSession: (id) => prisma.chatSession.findUnique({
    where: { id },
    select: { userId: true, status: true, finalPresentationId: true, finalPresentationUrl: true, strawmanPresentationId: true, strawmanPreviewUrl: true, blankPresentationId: true, blankPresentationUrl: true },
  }),
  layoutServiceToken: () => process.env.LAYOUT_SERVICE_TOKEN?.trim() || null,
  layoutBaseUrl: () => getLayoutServiceBaseUrl(),
  fetch: (input, init) => fetch(input, init),
})
const send = (r: { status: number; body: Record<string, unknown> }) => NextResponse.json(r.body, { status: r.status, headers: NO_STORE })

/** KN-17: the deck's "hide document names" setting for the chat in ?session= (switch NEXT_PUBLIC_STUDIO_KNOWLEDGE_HIDE_NAMES; off: 404). */
export async function GET(req: Request) {
  return send(await handleHideNames('GET', { sessionId: new URL(req.url).searchParams.get('session') }, deps()))
}

/** Body { session_id, hide }: sets it and answers what Layout holds now ({ hide, saved }). */
export async function PUT(req: Request) {
  let body: unknown = null
  try { body = await req.json() } catch { body = null }
  const o = body && typeof body === 'object' ? (body as Record<string, unknown>) : {}
  return send(await handleHideNames('PUT', { sessionId: o.session_id, hide: o.hide }, deps()))
}
