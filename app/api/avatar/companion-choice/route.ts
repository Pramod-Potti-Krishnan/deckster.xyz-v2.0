// PK-2012-P slice K (DECK-1, 21 Dec 2026; F10, CHAT-V2-FIX-K): GET /api/avatar/companion-choice -> 200 { chosen, primary_companion_id }: has the signed-in user CHOSEN a primary companion in Settings?
// GET /api/avatar/companions answers Felix both for "chose Felix" and for "chose nothing" (its fallback, DEFAULT_PRIMARY_COMPANION_ID), so the Studio chat (PK: Maya for everyone until they choose) asks
// here. chosen is true only when a stored primary exists and is still valid: a cast member, or an own companion the companions GET itself still resolves to (the same registry, generated packs and
// resolve, through handleCompanions); then primary_companion_id is that id, else null. Read-only: no cookie is set, the cookie is never echoed, nothing is logged, no new secret.
// Under /api/avatar so the HttpOnly profile cookie (Path=/api/avatar) is sent. Behind the Studio chat's switch (NEXT_PUBLIC_STUDIO_CHAT_V2 with NEXT_PUBLIC_STUDIO_V4_SHELL, each exact "true", default off)
// AND the primary-companion flags (primaryCompanionOn): off, signed out, or not a read: the one 404 (refuse()), as the companions route answers.
// The cookie is read and verified exactly as app/api/avatar/companions/route.ts does: its readCookieValue, hmacDigest, verifyCookieToken and their constants are COPIED VERBATIM below (a route file
// may export only its handlers, and that route is held by older changes' strips, so it is not edited); scripts/test-studio-chat-v2-fix-k.mjs proves the copies equal the originals.
import { createHmac, timingSafeEqual } from 'node:crypto'
import { getServerSession } from 'next-auth'
import type { NextRequest } from 'next/server'
import { canAccessAvatarPilot } from '@/lib/server/avatar-pilot-access'
import { canAccessHumanCall } from '@/lib/server/human-call-assets'
import { callCastRevision, STUDIO_COMPANION_CAST, RELEASED_HUMAN_COMPANION_IDS, isReleasedHumanCompanionId } from '@/lib/studio-companion'
import { authOptions } from '@/lib/auth-options'
import {
  handleCompanions,
  primaryCompanionOn,
  refuse,
  sanitizeStoredProfiles,
  STOCK_COMPANION_IDS,
  type RequestLike,
  type StoredPresenterProfiles,
} from '@/lib/server/avatar-pack-access'
import { listGeneratedSpawnPacks } from '@/lib/server/avatar-spawn-proxy'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const COOKIE_NAME = 'deckster_avatar_profiles'
const COOKIE_DOMAIN = 'deckster-avatar-profiles-v1:'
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

/** The Studio chat's switch, server side (the same two names, exact "true"). */
function studioChatV2On(env: NodeJS.ProcessEnv): boolean {
  return env.NEXT_PUBLIC_STUDIO_V4_SHELL === 'true' && env.NEXT_PUBLIC_STUDIO_CHAT_V2 === 'true'
}

/** The stored primary companion when the owner's signed cookie holds a valid one, else null (no key, no cookie, a bad or foreign cookie). */
function storedPrimary(request: Request, userId: string): string | null {
  const key = process.env.NEXTAUTH_SECRET
  if (typeof key !== 'string' || key.length === 0) return null
  const token = readCookieValue(request, COOKIE_NAME)
  if (token === null) return null
  const primary = verifyCookieToken(token, userId, key)?.primary_companion_id
  return typeof primary === 'string' && primary.length > 0 ? primary : null
}

function choiceResponse(chosen: string | null): Response {
  return new Response(JSON.stringify({ chosen: chosen !== null, primary_companion_id: chosen }), { status: 200, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store' } })
}

export async function GET(request: NextRequest) {
  if (!studioChatV2On(process.env) || !primaryCompanionOn(process.env)) return refuse()
  const method = typeof request?.method === 'string' ? request.method.toUpperCase() : ''
  if (method !== 'GET' && method !== 'HEAD') return refuse()
  let userId: string | null = null
  try {
    const session = await getServerSession(authOptions)
    const user = session?.user as { id?: unknown } | undefined
    userId = typeof user?.id === 'string' && user.id ? user.id : null
  } catch {
    userId = null
  }
  if (userId === null) return refuse()
  const primary = storedPrimary(request, userId)
  if (primary === null) return choiceResponse(null)
  if (callCastRevision && STUDIO_COMPANION_CAST.includes(primary)) return choiceResponse(primary)
  if (primary === 'tao') return choiceResponse(await canAccessAvatarPilot(request) ? primary : null)
  if (isReleasedHumanCompanionId(primary)) return choiceResponse(await canAccessHumanCall(request) ? primary : null)
  if (STOCK_COMPANION_IDS.includes(primary)) return choiceResponse(primary)
  // An own companion counts only while the companions GET itself still resolves to it (owned, live: the same check, not a copy of it).
  try {
    const owner = userId
    const answer = await handleCompanions(request, {
      env: process.env,
      userId: async () => owner,
      profileStore: { async read() { return { by_pack: {}, primary_companion_id: primary } }, async write() { return null } },
      listGenerated: id => listGeneratedSpawnPacks(id, { env: process.env, fetch: globalThis.fetch }),
    })
    const body = answer.status === 200 ? ((await answer.json()) as { primary_companion_id?: unknown }) : null
    return choiceResponse(body?.primary_companion_id === primary ? primary : null)
  } catch {
    return choiceResponse(null)
  }
}
