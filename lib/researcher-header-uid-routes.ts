/** Server-only Studio callers for the Researcher Stage A header identity routes. */
import { NextResponse } from 'next/server'
import { kgHeaders } from '@/lib/kg-proxy'
import {
  RESEARCHER_SESSION_TOKEN_HEADER,
  mintResearcherSessionToken,
  researcherSessionTokenSecret,
} from '@/lib/researcher-session-token'

type KgWriteRoute = 'subscribe' | 'unsubscribe' | 'query' | 'backfill' // KG-CONSENT-ME-TWINS
type KgRoute = 'settings' | 'purge' | 'stats' | 'graph' | 'search' | KgWriteRoute | { nodeId: string } // KG-CONSENT-ME-TWINS
type KgRequest =
  | { url: string; headers: Record<string, string>; options?: Pick<RequestInit, 'redirect' | 'cache'>; error?: undefined }
  | { error: NextResponse }

export function isResearcherHeaderUidRoutesEnabled(): boolean {
  return process.env.STUDIO_RESEARCHER_HEADER_UID_ROUTES_ENABLED === 'true'
}

export function isStudioKgConsentMeTwinsEnabled(): boolean { // KG-CONSENT-ME-TWINS
  return process.env.STUDIO_KG_CONSENT_ME_TWINS_V1_ENABLED === 'true' // KG-CONSENT-ME-TWINS
} // KG-CONSENT-ME-TWINS

const KG_WRITE_ROUTES = new Set<string>(['subscribe', 'unsubscribe', 'query', 'backfill']) // KG-CONSENT-ME-TWINS

/** Matches the canonical owner accepted by the paired Researcher receiver. */
export function isCanonicalResearcherOwner(userId: unknown): userId is string {
  return typeof userId === 'string' && userId === userId.trim()
    && /^[A-Za-z0-9][A-Za-z0-9._:-]{0,254}$/.test(userId)
    && !['anonymous', 'none', 'null', 'undefined'].includes(userId.toLowerCase())
}

export function buildKgResearcherRequest(
  baseUrl: string,
  route: KgRoute,
  userId: string,
  extraHeaders?: Record<string, string>,
  query?: Record<string, string>,
): KgRequest {
  const kgPath = '/api/v1/kg'
  const segment = typeof route === 'string' ? route : 'nodes/' + encodeURIComponent(route.nodeId)
  const queryString = Object.entries(query ?? {})
    .map(([key, value]) => encodeURIComponent(key) + '=' + encodeURIComponent(value))
    .join('&')
  const suffix = queryString ? '?' + queryString : ''

  const isWriteRoute = typeof route === 'string' && KG_WRITE_ROUTES.has(route) // KG-CONSENT-ME-TWINS
  const useMeRoute = isWriteRoute ? isStudioKgConsentMeTwinsEnabled() : isResearcherHeaderUidRoutesEnabled() // KG-CONSENT-ME-TWINS
  if (!useMeRoute) { // KG-CONSENT-ME-TWINS
    const legacyPath = isWriteRoute ? '/' + route // KG-CONSENT-ME-TWINS
      : route === 'settings' ? '/settings/' + userId
      : route === 'purge' ? '/' + userId
      : '/' + userId + '/' + segment
    return { url: baseUrl + kgPath + legacyPath + suffix, headers: kgHeaders(extraHeaders) }
  }

  const credential = researcherSessionTokenSecret()
  const minted = credential && isCanonicalResearcherOwner(userId)
    ? mintResearcherSessionToken({ secret: credential, sessionId: 'kg:' + userId, userId, ttlSeconds: 300 })
    : null
  if (!minted) {
    return { error: NextResponse.json(
      { error: 'Knowledge Graph authentication is not configured' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    ) }
  }

  const path = route === 'purge' ? '/me' : '/me/' + segment
  return {
    url: baseUrl.replace(/\/+$/, '') + kgPath + path + suffix,
    headers: kgHeaders({ ...extraHeaders, [RESEARCHER_SESSION_TOKEN_HEADER]: minted.token }),
    options: { redirect: 'manual', cache: 'no-store' },
  }
}

export function gdriveItemsQuery(userId: string): { owner_id: string } | undefined {
  return isResearcherHeaderUidRoutesEnabled() ? undefined : { owner_id: userId }
}
