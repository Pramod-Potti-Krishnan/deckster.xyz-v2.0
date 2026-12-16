// COMP-3 (CA2-231; CHIEF-UX Gold v3: AV-G6.11): Fail-closed playback-only server handler
// for /api/avatar/playback/[deckSlug]/[assetKind]/[...assetKey].
// Pure, zero console.*, zero DB/Prisma, zero raw pack URL exposure, zero secret reads.

import {
  PLAYBACK_REFUSAL_BODY,
  PLAYBACK_REFUSAL_STATUS,
  PLAYBACK_ROUTE_PREFIX,
  avatarTilePlaybackOn,
  validatePlaybackRequest,
  type PlaybackAssetKind,
} from '../avatar-tile-playback'

export type PlaybackEnv = Readonly<Record<string, string | undefined>>

export interface PlaybackRequestLike {
  method: string
  url: string
}

export interface PlaybackRouteParams {
  deckSlug: string
  assetKind: string
  assetKey: string | readonly string[]
}

export interface PlaybackDeckGrant {
  optIn: boolean
  companionId?: string | null
  assetUrl?: (
    assetKind: PlaybackAssetKind,
    assetKey: string,
  ) => Promise<string | null> | string | null
}

export interface PlaybackHandlerDeps {
  env: PlaybackEnv
  resolveDeckGrant: (deckSlug: string) => Promise<PlaybackDeckGrant | null>
}

export const AVATAR_PLAYBACK_DECK_GRANTS_VAR = 'AVATAR_PLAYBACK_DECK_GRANTS'

const DECK_SLUG_RE = /^[A-Za-z0-9][A-Za-z0-9-]{2,80}$/
const MAX_KEY_SEGMENTS = 6
const MAX_URL_LENGTH = 2048
const PRINTABLE_ASCII_RE = /^[\x21-\x7e]+$/
const GRANTS_MAX_CHARS = 100_000
const GRANTS_MAX_ENTRIES = 50
const RAW_PACK_MARKER = '/api/avatar/pack/'
const SAFE_COMPANIONS_PREFIX = '/companions/'

const hasOwn = (obj: object, key: string): boolean => Object.prototype.hasOwnProperty.call(obj, key)

/** Uniform fail-closed 404 response shared by every refusal reason (zero oracle). */
export function playbackNotFound(): Response {
  return new Response(PLAYBACK_REFUSAL_BODY, {
    status: PLAYBACK_REFUSAL_STATUS,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'private, no-store',
    },
  })
}

function isReadMethod(request: PlaybackRequestLike | null | undefined): boolean {
  const method = typeof request?.method === 'string' ? request.method.toUpperCase() : ''
  return method === 'GET' || method === 'HEAD'
}

function normalizeAssetKey(assetKey: string | readonly string[] | undefined): string | null {
  if (typeof assetKey === 'string') {
    return assetKey.length > 0 ? assetKey : null
  }
  if (!Array.isArray(assetKey) || assetKey.length < 1 || assetKey.length > MAX_KEY_SEGMENTS) {
    return null
  }
  for (const segment of assetKey) {
    if (
      typeof segment !== 'string' ||
      segment.length === 0 ||
      segment.includes('/') ||
      segment.includes('\\') ||
      segment.includes('%') ||
      segment.includes('..')
    ) {
      return null
    }
  }
  return assetKey.join('/')
}

function extractRawPathname(url: unknown): string | null {
  if (typeof url !== 'string' || url.length === 0 || url.length > MAX_URL_LENGTH) {
    return null
  }
  const match = /^(?:[A-Za-z][A-Za-z0-9+.-]*:\/\/[^/?#]*)?(\/[^?#]*)/.exec(url)
  return match ? match[1] : null
}

/**
 * Validates a minted playback redirect target so no open redirect, raw pack URL,
 * manifest path, or traversal link can ever leave this handler.
 * Accepts ONLY:
 *   - https:// URL (no credentials, no hash, no traversal, no /api/avatar/pack/, no manifest.json)
 *   - relative /companions/<path> (no traversal, no query/hash/percent, no manifest.json)
 */
export function validateMintedPlaybackUrl(url: unknown): string | null {
  if (
    typeof url !== 'string' ||
    url.length === 0 ||
    url.length > MAX_URL_LENGTH ||
    !PRINTABLE_ASCII_RE.test(url)
  ) {
    return null
  }
  const lower = url.toLowerCase()
  if (
    lower.includes(RAW_PACK_MARKER) ||
    lower.includes('manifest.json') ||
    lower.includes('..') ||
    lower.includes('\\')
  ) {
    return null
  }

  if (url.startsWith(SAFE_COMPANIONS_PREFIX)) {
    if (
      url.startsWith('//') ||
      url.includes('//') ||
      url.includes('%') ||
      url.includes('?') ||
      url.includes('#') ||
      url.endsWith('/')
    ) {
      return null
    }
    return url
  }

  if (!url.startsWith('https://')) {
    return null
  }

  const rawPathMatch = /^https:\/\/[^/?#]*(\/[^?#]*)(?:\?[^#]*)?$/.exec(url)
  if (!rawPathMatch) {
    return null
  }
  const rawPath = rawPathMatch[1]
  if (rawPath.includes('//') || rawPath.includes('..') || rawPath.includes('\\')) {
    return null
  }

  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return null
  }
  if (
    parsed.protocol !== 'https:' ||
    !parsed.hostname ||
    parsed.username ||
    parsed.password ||
    parsed.hash
  ) {
    return null
  }
  const parsedPathLower = parsed.pathname.toLowerCase()
  if (
    parsedPathLower.includes(RAW_PACK_MARKER) ||
    parsedPathLower.includes('manifest.json') ||
    parsedPathLower.includes('..') ||
    parsedPathLower.includes('//')
  ) {
    return null
  }
  return url
}

/**
 * Resolves an explicit playback-only deck grant from AVATAR_PLAYBACK_DECK_GRANTS (JSON map).
 * Default fail-closed null whenever unset, malformed, unknown, or not explicitly optIn === true.
 * Never reads raw pack secrets and never logs.
 */
export async function resolvePlaybackGrantFromEnv(
  env: PlaybackEnv | null | undefined,
  deckSlug: string,
): Promise<PlaybackDeckGrant | null> {
  if (!env || typeof deckSlug !== 'string' || !DECK_SLUG_RE.test(deckSlug)) {
    return null
  }
  const raw = env[AVATAR_PLAYBACK_DECK_GRANTS_VAR]
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > GRANTS_MAX_CHARS) {
    return null
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return null
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return null
  }
  const keys = Object.keys(parsed)
  if (keys.length > GRANTS_MAX_ENTRIES) {
    return null
  }
  if (!hasOwn(parsed, deckSlug)) {
    return null
  }
  const entry = (parsed as Record<string, unknown>)[deckSlug]
  if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) {
    return null
  }
  const record = entry as Record<string, unknown>
  if (record.optIn !== true) {
    return null
  }

  const rawAssets = record.assets
  const assetMap =
    typeof rawAssets === 'object' && rawAssets !== null && !Array.isArray(rawAssets)
      ? (rawAssets as Record<string, unknown>)
      : null

  const companionId =
    typeof record.companionId === 'string' && record.companionId.trim().length > 0
      ? record.companionId.trim()
      : null

  return {
    optIn: true,
    companionId,
    assetUrl: async (assetKind, assetKey) => {
      if (!assetMap) return null
      const lookupKey = `${assetKind}/${assetKey}`
      if (!hasOwn(assetMap, lookupKey)) return null
      const value = assetMap[lookupKey]
      return typeof value === 'string' ? value : null
    },
  }
}

/**
 * Fail-closed playback-only asset handler (AV-G6.11):
 * 1. Requires avatarTilePlaybackOn(deps.env) BEFORE touching resolveDeckGrant.
 * 2. Requires GET or HEAD.
 * 3. Validates deckSlug, assetKind, assetKey, and raw request pathname via validatePlaybackRequest.
 * 4. Requires explicit deck opt-in grant and safe minted https:// or /companions/ URL.
 * 5. Every refusal returns one identical 404 {"error":"Not found"} with Cache-Control: private, no-store.
 * 6. Success returns 302 with Location, Cache-Control: private, no-store, X-Content-Type-Options: nosniff,
 *    Referrer-Policy: no-referrer, and zero pack/owner identifiers in headers or body.
 */
export async function handleAvatarPlayback(
  request: PlaybackRequestLike,
  params: PlaybackRouteParams,
  deps: PlaybackHandlerDeps,
): Promise<Response> {
  if (!deps || !avatarTilePlaybackOn(deps.env)) {
    return playbackNotFound()
  }
  if (!isReadMethod(request)) {
    return playbackNotFound()
  }
  if (!params || typeof params !== 'object') {
    return playbackNotFound()
  }

  const normalizedKey = normalizeAssetKey(params.assetKey)
  if (normalizedKey === null) {
    return playbackNotFound()
  }

  const rawPath = extractRawPathname(request?.url)
  if (rawPath === null) {
    return playbackNotFound()
  }

  const validated = validatePlaybackRequest({
    enabled: true,
    deckOptIn: true,
    deckSlug: params.deckSlug,
    assetKind: params.assetKind,
    assetKey: normalizedKey,
    rawUrl: rawPath,
  })
  if (!validated.allowed) {
    return playbackNotFound()
  }
  if (rawPath !== `${PLAYBACK_ROUTE_PREFIX}/${validated.deckSlug}/${validated.assetKind}/${validated.assetKey}`) {
    return playbackNotFound()
  }

  let grant: PlaybackDeckGrant | null = null
  try {
    grant = await deps.resolveDeckGrant(validated.deckSlug)
  } catch {
    return playbackNotFound()
  }
  if (!grant || grant.optIn !== true || typeof grant.assetUrl !== 'function') {
    return playbackNotFound()
  }

  let mintedUrl: string | null = null
  try {
    mintedUrl = await grant.assetUrl(validated.assetKind, validated.assetKey)
  } catch {
    return playbackNotFound()
  }

  const safeUrl = validateMintedPlaybackUrl(mintedUrl)
  if (safeUrl === null) {
    return playbackNotFound()
  }

  return new Response(null, {
    status: 302,
    headers: {
      Location: safeUrl,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
    },
  })
}
