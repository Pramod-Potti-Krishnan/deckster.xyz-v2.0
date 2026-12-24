// AVATAR-W5 Step A (A-1) + F-N1 (CA2-228): GET & PATCH /api/avatar/companions, the signed-in user's own companions and optional presenter profiles.
// Thin route: the owner comes from the SERVER session here (middleware does not match /api/avatar),
// and lib/server/avatar-pack-access.ts decides everything (flags off, signed out -> the one 404).
// Presenter profile overrides are stored in an HMAC-SHA256 signed HttpOnly owner-bound cookie (never logged).
import { createHmac, timingSafeEqual } from 'node:crypto'
import { getServerSession } from 'next-auth'
import type { NextRequest } from 'next/server'
import { canAccessAvatarPilot } from '@/lib/server/avatar-pilot-access'
import { canAccessHumanCall } from '@/lib/server/human-call-assets'
import { callCastRevision, STUDIO_COMPANION_CAST, RELEASED_HUMAN_COMPANION_IDS } from '@/lib/studio-companion'
import { authOptions } from '@/lib/auth-options'
import {
  handleCompanions,
  sanitizeStoredProfiles,
  type PresenterProfileStore,
  type RequestLike,
  type StoredPresenterProfiles,
} from '@/lib/server/avatar-pack-access'
import { listGeneratedSpawnPacks } from '@/lib/server/avatar-spawn-proxy'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const COOKIE_NAME = 'deckster_avatar_profiles'
const COOKIE_DOMAIN = 'deckster-avatar-profiles-v1:'
const COOKIE_MAX_AGE = 31536000
const COOKIE_MAX_CHARS = 3800
const COOKIE_TOKEN_RE = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/

function readCookieValue(request: RequestLike, name: string): string | null {
  const headers = request.headers
  const raw =
    headers && typeof (headers as { get?: unknown }).get === 'function'
      ? (headers as { get(k: string): string | null }).get('cookie')
      : headers && typeof headers === 'object'
        ? ((headers as Record<string, string | undefined>).cookie ?? (headers as Record<string, string | undefined>).Cookie ?? null)
        : null
  if (typeof raw !== 'string' || raw.length === 0) return null
  const prefix = `${name}=`
  for (const part of raw.split(';')) {
    const trimmed = part.trim()
    if (trimmed.startsWith(prefix)) {
      return trimmed.slice(prefix.length)
    }
  }
  return null
}

function hmacDigest(key: string, payloadPart: string): Buffer {
  return createHmac('sha256', key).update(COOKIE_DOMAIN).update(payloadPart).digest()
}

function verifyCookieToken(token: string, userId: string, key: string): StoredPresenterProfiles | null {
  if (token.length === 0 || token.length > COOKIE_MAX_CHARS || !COOKIE_TOKEN_RE.test(token)) return null
  const dot = token.indexOf('.')
  if (dot <= 0 || dot !== token.lastIndexOf('.')) return null
  const payloadPart = token.slice(0, dot)
  const sigPart = token.slice(dot + 1)
  const expected = hmacDigest(key, payloadPart)
  const provided = Buffer.from(sigPart, 'base64url')
  if (provided.length !== expected.length || !timingSafeEqual(provided, expected)) return null
  if (provided.toString('base64url') !== sigPart) return null
  try {
    const decoded = JSON.parse(Buffer.from(payloadPart, 'base64url').toString('utf8')) as unknown
    if (!decoded || typeof decoded !== 'object' || Array.isArray(decoded)) return null
    const record = decoded as { v?: unknown; uid?: unknown; d?: unknown; p?: unknown; c?: unknown }
    if (record.v !== 1 || typeof record.uid !== 'string' || record.uid !== userId) return null
    return sanitizeStoredProfiles({ default_profile: record.d, by_pack: record.p, primary_companion_id: record.c }, STUDIO_COMPANION_CAST.concat(RELEASED_HUMAN_COMPANION_IDS))
  } catch {
    return null
  }
}

function buildCookieHeader(userId: string, state: StoredPresenterProfiles, key: string, secure: boolean): string {
  const clean = sanitizeStoredProfiles(state, STUDIO_COMPANION_CAST.concat(RELEASED_HUMAN_COMPANION_IDS))
  const payload: {
    v: 1
    uid: string
    d?: StoredPresenterProfiles['default_profile']
    p?: StoredPresenterProfiles['by_pack']
    c?: StoredPresenterProfiles['primary_companion_id']
  } = {
    v: 1,
    uid: userId,
  }
  if (clean.default_profile) payload.d = clean.default_profile
  if (Object.keys(clean.by_pack).length > 0) payload.p = clean.by_pack
  if (clean.primary_companion_id) payload.c = clean.primary_companion_id
  const payloadPart = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url')
  const sigPart = hmacDigest(key, payloadPart).toString('base64url')
  const token = `${payloadPart}.${sigPart}`
  if (token.length > COOKIE_MAX_CHARS) throw new Error('Profile cookie exceeds size limit')
  const attrs = `${COOKIE_NAME}=${token}; HttpOnly; SameSite=Lax; Path=/api/avatar; Max-Age=${COOKIE_MAX_AGE}`
  return secure ? `${attrs}; Secure` : attrs
}

function cookieProfileStore(request: NextRequest): PresenterProfileStore {
  return {
    async read(userId, req) {
      const key = process.env.NEXTAUTH_SECRET
      if (typeof key !== 'string' || key.length === 0) return null
      const token = readCookieValue(req, COOKIE_NAME)
      if (token === null) return null
      return verifyCookieToken(token, userId, key)
    },
    async write(userId, state) {
      const key = process.env.NEXTAUTH_SECRET
      if (typeof key !== 'string' || key.length === 0) throw new Error('Signing key unavailable')
      const secure = process.env.NODE_ENV === 'production' || (typeof request.url === 'string' && request.url.startsWith('https://'))
      return buildCookieHeader(userId, state, key, secure)
    },
  }
}

export async function GET(request: NextRequest) {
  return handleCompanions(request, {
    env: process.env,
    castIds: callCastRevision ? STUDIO_COMPANION_CAST : undefined,
    pilotTaoAvailable: () => canAccessAvatarPilot(request),
    pilotHumanCompanions: { ids: RELEASED_HUMAN_COMPANION_IDS, available: () => canAccessHumanCall(request) },
    userId: async () => {
      const session = await getServerSession(authOptions)
      const user = session?.user as { id?: unknown } | undefined
      return typeof user?.id === 'string' && user.id ? user.id : null
    },
    profileStore: cookieProfileStore(request),
    listGenerated: userId => listGeneratedSpawnPacks(userId, { env: process.env, fetch: globalThis.fetch }),
    confirmErased: () => request.headers.get('X-Avatar-Confirm-Erase'),
  })
}

export async function HEAD(request: NextRequest) {
  return GET(request)
}

export async function POST(request: NextRequest) {
  return GET(request)
}

export async function PUT(request: NextRequest) {
  return GET(request)
}

export async function PATCH(request: NextRequest) {
  return GET(request)
}

export async function DELETE(request: NextRequest) {
  return GET(request)
}

export async function OPTIONS(request: NextRequest) {
  return GET(request)
}
