/**
 * PL-70 Step B Slice B1: server-side Duplicate Deck orchestration (server-only).
 *
 * Flags:
 *   - STUDIO_SERVER_DUPLICATE_DECK_V1_ENABLED (server, exact "true", default off):
 *     off = POST /api/presentations/[id]/duplicate returns 404 before reading body or DB.
 *   - NEXT_PUBLIC_STUDIO_SERVER_DUPLICATE_DECK_V1_ENABLED (client, exact "true", default off):
 *     off = browser keeps the existing flow in lib/studio-duplicate-deck.ts.
 *
 * Cross-service ownership invariant:
 *   Layout's owner_propagation.check_reader() skips ownership enforcement for trusted service callers
 *   (X-Layout-Service-Token). This module therefore MUST authenticate the caller via dbVerifiedSessionUserId(),
 *   verify the caller owns sourceSessionId, and verify sourceSessionId's stored slot matches presentationId
 *   BEFORE invoking Layout POST /api/presentations/{id}/duplicate.
 *
 * CA-78 log hygiene: log fixed event labels and reason codes only — never raw user IDs, session IDs,
 * presentation IDs, titles, URLs, emails, or tokens.
 */
import { createHmac } from 'node:crypto'
import {
  COPY_SESSION_NOT_REMOVED_NOTE,
  COPY_STRAY_NOTE,
  COPY_UNFINISHED_MESSAGE,
  LAYOUT_FAILURE_MESSAGE,
  duplicateTitle,
  presentationIdFromUrl,
  type DeckSlot,
  type LayoutFailureReason,
} from '@/lib/studio-duplicate-deck'

const ADOPT_ENTITLEMENT_DOMAIN = 'deckster-rest-v1.'
const ADOPT_ENTITLEMENT_TTL_SECONDS = 120
const ADOPT_ENTITLEMENT_MAX_BYTES = 4096

/**
 * Mint a POST-bound deckster-rest-v1 X-Deckster-Entitlement token for a DB-verified userId
 * calling Director /adopt-duplicate, decoupled from STUDIO_DIRECTOR_REST_SIGN_ALL_ENABLED.
 * Returns null when DIRECTOR_WS_AUTH_SECRET is unset or inputs are invalid.
 */
export function mintDuplicateAdoptEntitlement(input: {
  sub: string
  path: string
  nowSeconds?: number
}): string | null {
  const secret = process.env.DIRECTOR_WS_AUTH_SECRET
  if (!secret) return null
  if (typeof input.sub !== 'string' || !input.sub) return null
  if (typeof input.path !== 'string' || !input.path) return null
  const iat = input.nowSeconds ?? Math.floor(Date.now() / 1000)
  const payload = Buffer.from(
    JSON.stringify({
      v: 1,
      typ: 'rest',
      sub: input.sub,
      iat,
      exp: iat + ADOPT_ENTITLEMENT_TTL_SECONDS,
      m: 'POST',
      path: input.path,
    }),
    'utf8',
  ).toString('base64url')
  const signature = createHmac('sha256', secret)
    .update(ADOPT_ENTITLEMENT_DOMAIN + payload)
    .digest('base64url')
  const value = `${payload}.${signature}`
  return Buffer.byteLength(value, 'utf8') > ADOPT_ENTITLEMENT_MAX_BYTES ? null : value
}

export const STUDIO_SERVER_DUPLICATE_DECK_FLAG = 'STUDIO_SERVER_DUPLICATE_DECK_V1_ENABLED'
export const NEXT_PUBLIC_STUDIO_SERVER_DUPLICATE_DECK_FLAG = 'NEXT_PUBLIC_STUDIO_SERVER_DUPLICATE_DECK_V1_ENABLED'

export const PRESENTATION_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,254}$/
export const SESSION_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/
export const OPERATION_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/

export type ServerDeckSlot = DeckSlot | 'blank'

export function isStudioServerDuplicateDeckEnabled(): boolean {
  return process.env.STUDIO_SERVER_DUPLICATE_DECK_V1_ENABLED === 'true'
}

export interface SourceSessionRecord {
  id: string
  userId: string
  status: string | null
  title: string | null
  currentStage: number | null
  slideCount: number | null
  finalPresentationId: string | null
  finalPresentationUrl: string | null
  strawmanPresentationId: string | null
  strawmanPreviewUrl: string | null
  blankPresentationId: string | null
  blankPresentationUrl: string | null
}

export interface FinalizeCopySessionInput {
  sessionId: string
  userId: string
  slot: ServerDeckSlot
  presentationId: string
  presentationUrl: string
  currentStage: number
  slideCount: number
  lastMessageAt: Date
  copiedFrom: { sessionId: string; title: string }
}

export interface ServerDuplicateDeckDeps {
  verifyUserId: () => Promise<string | null>
  findSourceSession: (sessionId: string) => Promise<SourceSessionRecord | null>
  hasForeignOwner: (presentationId: string, userId: string) => Promise<boolean>
  createCopySession: (input: { sessionId: string; userId: string; title: string }) => Promise<Record<string, unknown>>
  finalizeCopySession: (input: FinalizeCopySessionInput) => Promise<Record<string, unknown>>
  softDeleteSession: (sessionId: string, userId: string) => Promise<boolean>
  layoutServiceToken: () => string | null
  layoutBaseUrl: () => string | null
  directorBaseUrl: () => string | null
  directorEntitlementHeader: (args: { userId: string; path: string }) => Promise<string | null> | string | null
  fetch: (input: string, init?: RequestInit) => Promise<Response>
  newId: () => string
  now: () => Date
  log?: (event: string, reason: string) => void
}

export interface ServerDuplicateDeckResponse {
  status: number
  body: Record<string, unknown>
}

function defaultLog(event: string, reason: string): void {
  console.warn(`[studio-duplicate-deck-server] ${event}: ${reason}`)
}

function slotMatchesPresentationId(
  storedId: string | null | undefined,
  storedUrl: string | null | undefined,
  wantedId: string,
): boolean {
  const id = typeof storedId === 'string' ? storedId.trim() : ''
  if (id) return id === wantedId
  const fromUrl = presentationIdFromUrl(storedUrl)
  return Boolean(fromUrl && fromUrl === wantedId)
}

export function matchSourceSessionSlot(
  session: SourceSessionRecord,
  presentationId: string,
  requestedSlot?: DeckSlot | null,
): ServerDeckSlot | null {
  const matches: Record<ServerDeckSlot, boolean> = {
    final: slotMatchesPresentationId(session.finalPresentationId, session.finalPresentationUrl, presentationId),
    strawman: slotMatchesPresentationId(session.strawmanPresentationId, session.strawmanPreviewUrl, presentationId),
    blank: slotMatchesPresentationId(session.blankPresentationId, session.blankPresentationUrl, presentationId),
  }
  if (requestedSlot) {
    return matches[requestedSlot] ? requestedSlot : null
  }
  if (matches.final) return 'final'
  if (matches.strawman) return 'strawman'
  if (matches.blank) return 'blank'
  return null
}

function stageForSlot(slot: ServerDeckSlot, sourceStage: number | null | undefined): number {
  if (slot === 'blank') return 0
  return Number.isInteger(sourceStage) && (sourceStage as number) >= 4 && (sourceStage as number) <= 6
    ? (sourceStage as number)
    : slot === 'final' ? 6 : 4
}

function copyViewerUrl(base: string, body: Record<string, unknown>, id: string): string {
  const trimmed = base.replace(/\/+$/, '')
  const candidate =
    typeof body.presentation_url === 'string' && body.presentation_url ? body.presentation_url
      : typeof body.url === 'string' && body.url ? body.url : ''
  if (/^https?:\/\//i.test(candidate)) return candidate
  if (candidate.startsWith('/')) return `${trimmed}${candidate}`
  return `${trimmed}/p/${encodeURIComponent(id)}`
}

async function readJsonSafe(response: Response): Promise<Record<string, unknown> | null> {
  try {
    const parsed = await response.json()
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null
  } catch {
    return null
  }
}

function layoutError(status: number, code: string, reason: LayoutFailureReason): ServerDuplicateDeckResponse {
  return {
    status,
    body: {
      ok: false,
      error: code,
      step: 'layout',
      reason,
      message: LAYOUT_FAILURE_MESSAGE[reason],
    },
  }
}

function parseRequestBody(raw: unknown): {
  sourceSessionId: string
  operationId: string | null
  slot: DeckSlot | null
  shownTitle: string | null
} | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const obj = raw as Record<string, unknown>
  const sourceSessionId = typeof obj.sourceSessionId === 'string' ? obj.sourceSessionId.trim() : ''
  if (!SESSION_ID_PATTERN.test(sourceSessionId)) return null

  let operationId: string | null = null
  if (obj.operationId !== undefined && obj.operationId !== null) {
    if (typeof obj.operationId !== 'string' || !OPERATION_ID_PATTERN.test(obj.operationId.trim())) return null
    operationId = obj.operationId.trim()
  }

  let slot: DeckSlot | null = null
  if (obj.slot !== undefined && obj.slot !== null) {
    if (obj.slot !== 'final' && obj.slot !== 'strawman') return null
    slot = obj.slot
  }

  let shownTitle: string | null = null
  if (obj.shownTitle !== undefined && obj.shownTitle !== null) {
    if (typeof obj.shownTitle !== 'string' || obj.shownTitle.length > 300) return null
    shownTitle = obj.shownTitle.trim() || null
  }

  return { sourceSessionId, operationId, slot, shownTitle }
}

/**
 * Pure/injectable handler body for POST /api/presentations/[id]/duplicate.
 */
export async function executeServerDuplicateDeck(args: {
  presentationId: string
  rawBody: unknown
  deps: ServerDuplicateDeckDeps
}): Promise<ServerDuplicateDeckResponse> {
  const { presentationId, rawBody, deps } = args
  const log = deps.log ?? defaultLog

  if (!isStudioServerDuplicateDeckEnabled()) {
    return { status: 404, body: { error: 'not_enabled' } }
  }

  if (typeof presentationId !== 'string' || !PRESENTATION_ID_PATTERN.test(presentationId)) {
    return { status: 400, body: { error: 'invalid_request' } }
  }

  const parsed = parseRequestBody(rawBody)
  if (!parsed) {
    return { status: 400, body: { error: 'invalid_request' } }
  }

  let userId: string | null
  try {
    userId = await deps.verifyUserId()
  } catch {
    log('refused', 'identity_lookup_failed')
    return { status: 503, body: { error: 'identity_lookup_failed' } }
  }
  if (!userId) {
    return { status: 401, body: { error: 'Unauthorized' } }
  }

  // Mandatory ownership + slot match guard BEFORE calling Layout with a service token.
  let sourceSession: SourceSessionRecord | null
  try {
    sourceSession = await deps.findSourceSession(parsed.sourceSessionId)
  } catch {
    log('error', 'source_session_lookup_failed')
    return { status: 503, body: { error: 'session_lookup_failed' } }
  }

  if (!sourceSession || sourceSession.status === 'deleted' || sourceSession.userId !== userId) {
    log('refused', 'source_session_not_owned')
    return { status: 404, body: { error: 'duplicate_not_allowed' } }
  }

  const resolvedSlot = matchSourceSessionSlot(sourceSession, presentationId, parsed.slot)
  if (!resolvedSlot) {
    log('refused', 'source_slot_mismatch')
    return { status: 404, body: { error: 'duplicate_not_allowed' } }
  }

  // Non-evictable #658-pattern foreign-owner existence check BEFORE calling Layout with service token.
  let foreignOwned: boolean
  try {
    foreignOwned = await deps.hasForeignOwner(presentationId, userId)
  } catch {
    log('error', 'foreign_owner_lookup_failed')
    return { status: 503, body: { error: 'session_lookup_failed' } }
  }
  if (foreignOwned) {
    log('refused', 'foreign_owner_conflict')
    return { status: 404, body: { error: 'duplicate_not_allowed' } }
  }

  const layoutToken = deps.layoutServiceToken()
  if (!layoutToken) {
    log('refused', 'layout_token_missing')
    return layoutError(503, 'duplicate_not_configured', 'not_configured')
  }

  let layoutBase: string | null = null
  try {
    layoutBase = deps.layoutBaseUrl()
  } catch {
    layoutBase = null
  }
  if (!layoutBase) {
    log('refused', 'layout_url_missing')
    return layoutError(503, 'layout_not_configured', 'not_configured')
  }

  const sourceLabel = parsed.shownTitle || (typeof sourceSession.title === 'string' && sourceSession.title.trim()) || 'Untitled Presentation'
  const copyTitle = duplicateTitle(sourceLabel)
  const operationId = parsed.operationId ?? deps.newId()
  const newSessionId = deps.newId()

  let layoutResponse: Response
  try {
    layoutResponse = await deps.fetch(
      `${layoutBase.replace(/\/+$/, '')}/api/presentations/${encodeURIComponent(presentationId)}/duplicate`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Layout-Service-Token': layoutToken,
          'X-Deckster-User-Id': userId,
        },
        body: JSON.stringify({ operation_id: operationId, title: copyTitle }),
        cache: 'no-store',
      },
    )
  } catch {
    log('error', 'layout_unreachable')
    return layoutError(502, 'layout_unreachable', 'unreachable')
  }

  const layoutBody = await readJsonSafe(layoutResponse)
  if (!layoutResponse.ok) {
    if (layoutResponse.status === 404) {
      const detail = typeof layoutBody?.detail === 'string' ? layoutBody.detail : ''
      if (/presentation not found/i.test(detail)) {
        return layoutError(404, 'source_missing', 'source_missing')
      }
      return layoutError(404, 'layout_unavailable', 'unavailable')
    }
    log('error', `layout_status_${layoutResponse.status}`)
    return layoutError(502, 'layout_failed', 'failed')
  }

  const copyId =
    typeof layoutBody?.presentation_id === 'string' && layoutBody.presentation_id ? layoutBody.presentation_id
      : typeof layoutBody?.id === 'string' && layoutBody.id ? layoutBody.id : ''
  if (!layoutBody || layoutBody.success === false || !copyId) {
    log('error', 'layout_invalid_body')
    return layoutError(502, 'layout_failed', 'failed')
  }

  const presentationUrl = copyViewerUrl(layoutBase, layoutBody, copyId)
  const slideCount =
    typeof layoutBody.slide_count === 'number' && Number.isInteger(layoutBody.slide_count) && layoutBody.slide_count >= 0
      ? layoutBody.slide_count
      : (sourceSession.slideCount ?? 0)
  const currentStage = stageForSlot(resolvedSlot, sourceSession.currentStage)
  const reused = layoutBody.reused === true

  let createdSession = false
  try {
    await deps.createCopySession({
      sessionId: newSessionId,
      userId,
      title: copyTitle,
    })
    createdSession = true

    const finalizedSession = await deps.finalizeCopySession({
      sessionId: newSessionId,
      userId,
      slot: resolvedSlot,
      presentationId: copyId,
      presentationUrl,
      currentStage,
      slideCount,
      lastMessageAt: deps.now(),
      copiedFrom: { sessionId: sourceSession.id, title: sourceLabel },
    })

    // Optional Director adoption (runs only when Director URL + entitlement signer are configured).
    let directorAdopted = false
    const directorBase = deps.directorBaseUrl()
    if (directorBase) {
      const adoptPath = `/api/sessions/${encodeURIComponent(newSessionId)}/adopt-duplicate`
      const entitlement = await deps.directorEntitlementHeader({ userId, path: adoptPath })
      if (entitlement) {
        try {
          const adoptResp = await deps.fetch(`${directorBase.replace(/\/+$/, '')}${adoptPath}`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Deckster-Entitlement': entitlement,
            },
            body: JSON.stringify({ user_id: userId, presentation_id: copyId }),
            cache: 'no-store',
          })
          if (adoptResp.ok) {
            directorAdopted = true
          } else if (adoptResp.status !== 404) {
            log('warn', `director_adopt_status_${adoptResp.status}`)
          }
        } catch {
          log('warn', 'director_adopt_unreachable')
        }
      }
    }

    return {
      status: 200,
      body: {
        ok: true,
        sessionId: newSessionId,
        title: copyTitle,
        slot: resolvedSlot === 'blank' ? 'strawman' : resolvedSlot,
        presentationId: copyId,
        presentationUrl,
        slideCount,
        currentStage,
        reused,
        directorAdopted,
        session: finalizedSession,
      },
    }
  } catch {
    log('error', 'session_persist_failed')
    let sessionCleanup: 'removed' | 'failed' = 'removed'
    if (createdSession) {
      try {
        const cleaned = await deps.softDeleteSession(newSessionId, userId)
        sessionCleanup = cleaned ? 'removed' : 'failed'
      } catch {
        sessionCleanup = 'failed'
      }
    }
    return {
      status: 500,
      body: {
        ok: false,
        error: 'session_unfinished',
        step: 'session',
        message: [
          COPY_UNFINISHED_MESSAGE,
          COPY_STRAY_NOTE,
          ...(sessionCleanup === 'failed' ? [COPY_SESSION_NOT_REMOVED_NOTE] : []),
        ].join(' '),
        strayLayoutPresentationId: copyId,
        sessionCleanup,
      },
    }
  }
}
