import { requireServiceUrl, ServiceUrlConfigError } from '@/lib/service-url'
import { directorRestSignRefusalBody, requireDirectorRestSignHeaders } from '@/lib/studio-director-rest-sign' // DIRECTOR-REST-SIGN
import { resolveDirectorUserId } from '@/lib/studio-director-rest-sign'
import { directorEmailFallbackRead, missOnEmpty } from '@/lib/studio-director-email-fallback' // DUAL-LOOKUP
import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth-options'
import { requireApprovedUser } from '@/lib/api-hardening'
import { brandKitSignedHeaders, brandKitSignedInit } from '@/lib/studio-brand-kit-server' // BRAND-KIT-CALLER (NEXT_PUBLIC_STUDIO_BRAND_KIT): signs the Director call when the flag AND the entitlement flag are on; off, nothing is added

function directorBaseUrl(): string {
  return requireServiceUrl('Director', [{ name: 'DIRECTOR_API_URL', value: process.env.DIRECTOR_API_URL }])
}

async function resolveUserId(): Promise<string | null> {
  const session = await getServerSession(authOptions)
  const uid = (session?.user as { id?: string } | undefined)?.id || session?.user?.email
  return resolveDirectorUserId(uid)
}

export async function GET() {
  const userId = await resolveUserId()
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    const signed = await requireDirectorRestSignHeaders(userId, 'GET', { path: `/api/users/${encodeURIComponent(userId)}/themes` }) // DIRECTOR-REST-SIGN
    if (!signed.ok) return NextResponse.json(directorRestSignRefusalBody(signed), { status: signed.status }) // DIRECTOR-REST-SIGN
    const r = await fetch(
      `${directorBaseUrl()}/api/users/${encodeURIComponent(userId)}/themes`,
      ((_b: RequestInit, _h: Record<string, string>) => Object.keys(_h).length ? { ..._b, headers: { ...(_b.headers as Record<string, string> | undefined), ..._h } } : _b)( // DIRECTOR-REST-SIGN
      { cache: 'no-store', ...brandKitSignedInit(userId, 'GET') }, // BRAND-KIT-CALLER
      signed.headers), // DIRECTOR-REST-SIGN
    )
    const legacy = await directorEmailFallbackRead(r, userId, (id, headers) => fetch(`${directorBaseUrl()}/api/users/${encodeURIComponent(id)}/themes`, { cache: 'no-store', headers }), missOnEmpty('themes')) // DUAL-LOOKUP
    if (legacy) return NextResponse.json(await legacy.json(), { status: legacy.status }) // DUAL-LOOKUP
    const body = await r.json()
    return NextResponse.json(body, { status: r.status })
  } catch (error) {
    if (error instanceof ServiceUrlConfigError) return NextResponse.json({ error: error.message, code: error.code }, { status: 503 })
    return NextResponse.json(
      { error: 'director_unreachable', themes: [], count: 0 },
      { status: 502 },
    )
  }
}

export async function POST(req: NextRequest) {
  // STUDIO_API_HARDENING_V1_ENABLED (server, default off): approved users only, read from the DB. Off, this returns null and nothing changes.
  const notApproved = await requireApprovedUser()
  if (notApproved) return notApproved
  const userId = await resolveUserId()
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  let payload: unknown
  try {
    payload = await req.json()
  } catch {
    return NextResponse.json({ error: 'invalid json' }, { status: 400 })
  }
  try {
    const signed = await requireDirectorRestSignHeaders(userId, 'POST', { path: `/api/users/${encodeURIComponent(userId)}/themes` }) // DIRECTOR-REST-SIGN
    if (!signed.ok) return NextResponse.json(directorRestSignRefusalBody(signed), { status: signed.status }) // DIRECTOR-REST-SIGN
    const r = await fetch(
      `${directorBaseUrl()}/api/users/${encodeURIComponent(userId)}/themes`,
      {
        method: 'POST',
        ...((_b: { headers: Record<string, string> }, _h: Record<string, string>) => Object.keys(_h).length ? { headers: { ..._b.headers, ..._h } } : _b)({ // DIRECTOR-REST-SIGN
        headers: { 'Content-Type': 'application/json', ...brandKitSignedHeaders(userId, 'POST') }, // BRAND-KIT-CALLER
        }, signed.headers), // DIRECTOR-REST-SIGN
        body: JSON.stringify(payload),
      },
    )
    const body = await r.json()
    return NextResponse.json(body, { status: r.status })
  } catch (error) {
    if (error instanceof ServiceUrlConfigError) return NextResponse.json({ error: error.message, code: error.code }, { status: 503 })
    return NextResponse.json({ error: 'director_unreachable' }, { status: 502 })
  }
}
