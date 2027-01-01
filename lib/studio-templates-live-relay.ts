// Studio Templates, live (NEXT_PUBLIC_STUDIO_TEMPLATES_LIVE, lib/studio-templates-live.ts): the one server-side relay behind app/api/templates/{typical-time,previews/draw-missing,[id]/previews,[id]/places,[id]/place-choices}.
// Director's six reads and writes sit under /api/template-ingest/stage (the Composer library front door), so the relay takes the same identity the library proxy
// (app/api/composer-library/[...path]/route.ts) takes: the signed-in person's own user id from the database, and the front-door bearer token. The token and the id are never sent to the browser;
// no title or name is logged; nothing is logged at all. Switch off (or the library proxy off) every route here answers 404 before it reads the session or calls Director.
import { requireServiceUrl, ServiceUrlConfigError } from '@/lib/service-url'
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth-options'
import { requireApprovedUser } from '@/lib/api-hardening'
import { prisma } from '@/lib/prisma'
import { requireComposerServiceUrl } from '@/lib/composer-library'
import { studioTemplatesLiveOn } from '@/lib/studio-templates-live'

export const SAFE_ID = /^[a-zA-Z0-9_-]{1,200}$/
export const MAX_BODY_BYTES = 64 * 1024

const NOT_FOUND = () => NextResponse.json({ error: 'Not found' }, { status: 404 })

/** The relay's whole job: one call to Director's stage front door. `path` is what follows /api/template-ingest/stage/ (already validated by the route). */
export async function relayTemplatesLive(args: { method: 'GET' | 'POST' | 'PUT'; path: string; body?: unknown }): Promise<NextResponse> {
  if (!studioTemplatesLiveOn() || process.env.NEXT_PUBLIC_COMPOSER_LIBRARY_ENABLED !== 'true') return NOT_FOUND()
  const notApproved = await requireApprovedUser()
  if (notApproved) return notApproved
  const session = await getServerSession(authOptions)
  if (!session?.user?.email) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  let userId: string
  try {
    const user = await prisma.user.findUnique({ where: { email: session.user.email }, select: { id: true } })
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    userId = user.id
  } catch {
    return NextResponse.json({ error: 'Could not verify the template library account.' }, { status: 503 })
  }
  let base: string
  const token = process.env.COMPOSER_FRONTDOOR_TOKEN
  try {
    const configured = requireServiceUrl('Template library Director', [{ name: 'COMPOSER_DIRECTOR_URL', value: process.env.COMPOSER_DIRECTOR_URL }])
    base = requireComposerServiceUrl(configured, 'directorv40-uat.up.railway.app')
    if (!token) throw new Error('missing token')
  } catch (error) {
    if (error instanceof ServiceUrlConfigError) return NextResponse.json({ error: error.message, code: error.code }, { status: 503 })
    return NextResponse.json({ error: 'Template library is not configured.' }, { status: 503 })
  }
  const body = args.body === undefined ? undefined : JSON.stringify(args.body)
  try {
    const response = await fetch(`${base}/api/template-ingest/stage/${args.path}`, {
      method: args.method,
      headers: { Authorization: `Bearer ${token}`, 'X-Composer-User-Id': userId, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body,
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(25000),
    })
    const answer = await response.json().catch(() => null)
    if (answer === null || typeof answer !== 'object') return NextResponse.json({ error: 'Template library is temporarily unavailable.' }, { status: response.ok ? 502 : response.status })
    return NextResponse.json(answer, { status: response.status, headers: { 'Cache-Control': 'no-store' } })
  } catch {
    return NextResponse.json({ error: 'Template library is temporarily unavailable.' }, { status: 502 })
  }
}

export const badRequest = (message: string) => NextResponse.json({ error: message }, { status: 400 })
export const notFound = NOT_FOUND
