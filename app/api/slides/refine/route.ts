import { requireServiceUrl, ServiceUrlConfigError } from '@/lib/service-url'
import { directorRestSignRefusalBody, requireDirectorRestSignHeaders } from '@/lib/studio-director-rest-sign' // DIRECTOR-REST-SIGN
import { resolveDirectorUserId } from '@/lib/studio-director-rest-sign'
import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth-options'
import { REFINE_BODY_KEYS, isApiHardeningEnabled, pickAllowedKeys, requireApprovedUser, requireSessionOwner } from '@/lib/api-hardening'

export const maxDuration = 300

type SessionUserWithId = {
  id?: string | null
  email?: string | null
}

function directorBaseUrl(): string {
  return requireServiceUrl('Slide Composer Director', [
    { name: 'SLIDE_COMPOSER_DIRECTOR_URL', value: process.env.SLIDE_COMPOSER_DIRECTOR_URL },
    { name: 'DIRECTOR_API_URL', value: process.env.DIRECTOR_API_URL },
    { name: 'NEXT_PUBLIC_DIRECTOR_API_URL', value: process.env.NEXT_PUBLIC_DIRECTOR_API_URL },
  ], { stripTrailingSlash: true })
}

export async function POST(req: NextRequest) {
  // STUDIO_API_HARDENING_V1_ENABLED (server, default off): approved users only, read from the DB. Off, this returns null and nothing changes.
  const notApproved = await requireApprovedUser()
  if (notApproved) return notApproved
  if (process.env.NEXT_PUBLIC_SLIDE_REFINER_ENABLED !== 'true') {
    return NextResponse.json(
      { error: 'Slide Refiner is disabled' },
      { status: 404 },
    )
  }

  const session = await getServerSession(authOptions)
  const sessionUser = session?.user as SessionUserWithId | undefined
  const userId = await resolveDirectorUserId(sessionUser?.id || sessionUser?.email)
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  let body: Record<string, unknown>
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
  }

  // STUDIO_API_HARDENING_V1_ENABLED (server, default off): the session (and presentation) must be the caller's own. Off, null.
  const notOwner = await requireSessionOwner(sessionUser?.id, body.session_id, body.presentation_id)
  if (notOwner) return notOwner

  const payload = {
    // Hardening on: only the keys the Studio sends are forwarded.
    ...(isApiHardeningEnabled() ? pickAllowedKeys(body, REFINE_BODY_KEYS) : body),
    user_id: userId,
  }

  const signed = await requireDirectorRestSignHeaders(userId, 'POST', { path: `/api/v1/slides/refine-one` })
  if (!signed.ok) return NextResponse.json(directorRestSignRefusalBody(signed, { status: 'error', stage: 'proxy' }), { status: signed.status })

  try {
    const response = await fetch(`${directorBaseUrl()}/api/v1/slides/refine-one`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...signed.headers, // DIRECTOR-REST-SIGN
      },
      body: JSON.stringify(payload),
      cache: 'no-store',
    })

    const text = await response.text()
    let data: unknown = null
    if (text) {
      try {
        data = JSON.parse(text)
      } catch {
        data = { error: text }
      }
    }

    return NextResponse.json(data, { status: response.status })
  } catch (error) {
    if (error instanceof ServiceUrlConfigError) return NextResponse.json({ error: error.message, code: error.code, status: 'error', stage: 'proxy', errors: [error.message] }, { status: 503 })
    return NextResponse.json(
      {
        status: 'error',
        stage: 'proxy',
        errors: [error instanceof Error ? error.message : 'Director proxy failed'],
      },
      { status: 502 },
    )
  }
}
