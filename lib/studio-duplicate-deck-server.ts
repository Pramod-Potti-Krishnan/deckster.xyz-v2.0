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
 *   (X-Layout-Service-Token). This module therefore:
 *     1. Authenticates the caller via dbVerifiedSessionUserId(), verifies the caller owns sourceSessionId,
 *        verifies sourceSessionId's stored slot matches presentationId, and checks hasForeignOwner().
 *     2. Calls Layout POST /api/presentations/{id}/viewer-ticket?scope=edit with X-Layout-Service-Token +
 *        X-Deckster-User-Id so Layout enforces canonical deck ownership before minting an edit-scoped ticket.
 *     3. Calls Layout POST /api/presentations/{id}/duplicate with X-Layout-Viewer-Ticket ONLY (never
 *        X-Layout-Service-Token or X-Deckster-User-Id), so LayoutAuthMiddleware enforces ticket ownership end-to-end.
 *
 * Idempotency:
 *   When operationId is supplied, newSessionId is derived deterministically from
 *   (userId, sourceSessionId, presentationId, operationId). Sequential retries and concurrent P2002
 *   races reuse the single Studio ChatSession without creating duplicates or soft-deleting the winner.
 *
 * CA-78 log hygiene: log fixed event labels and reason codes only — never raw user IDs, session IDs,
 * presentation IDs, titles, URLs, emails, or tokens.
 */
import { createHash, createHmac } from 'node:crypto'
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
const DUP_SESSION_ID_PREFIX = 'deckster-dup-session-v1:'

/**
 * Derive a deterministic RFC-4122-shaped UUID scoped to (userId, sourceSessionId, presentationId, operationId)
 * so sequential and concurrent retries of the same operation resolve to the exact same Studio ChatSession ID.
 */
export function deriveCopySessionId(
  userId: string,
  sourceSessionId: string,
  presentationId: string,
  operationId: string,
): string {
  const digest = createHash('sha256')
    .update(DUP_SESSION_ID_PREFIX + JSON.stringify([userId, sourceSessionId, presentationId, operationId]))
    .digest()
  const bytes = Uint8Array.from(digest.subarray(0, 16))
  bytes[6] = (bytes[6] & 0x0f) | 0x50
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = Buffer.from(bytes).toString('hex')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`
}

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
  title: string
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
  findExistingCopySession: (sessionId: string, userId: string) => Promise<Record<string, unknown> | null>
  createCopySession: (input: { sessionId: string; userId: string; title: string }) => Promise<Record<string, unknown>>
  finalizeCopySession: (input: FinalizeCopySessionInput) => Promise<Record<string, unknown> | null>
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

function sessionHoldsCopyId(session: Record<string, unknown>, slot: ServerDeckSlot, copyId: string): boolean {
  const key =
    slot === 'final' ? 'finalPresentationId'
      : slot === 'strawman' ? 'strawmanPresentationId'
        : 'blankPresentationId'
  return session[key] === copyId
}

function isIncompleteCopySession(session: Record<string, unknown>): boolean {
  for (const key of ['finalPresentationId', 'strawmanPresentationId', 'blankPresentationId'] as const) {
    const val = session[key]
    if (typeof val === 'string' && val.trim().length > 0) return false
  }
  return true
}

function isCompletedCopySession(session: Record<string, unknown>, slot: ServerDeckSlot, copyId: string): boolean {
  return session.status !== 'deleted' && sessionHoldsCopyId(session, slot, copyId)
}

function isUniqueConstraintError(error: unknown): boolean {
  return Boolean(error && typeof error === 'object' && (error as { code?: unknown }).code === 'P2002')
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

async function tryDirectorAdopt(args: {
  deps: ServerDuplicateDeckDeps
  newSessionId: string
  userId: string
  copyId: string
  log: (event: string, reason: string) => void
}): Promise<boolean> {
  const { deps, newSessionId, userId, copyId, log } = args
  const directorBase = deps.directorBaseUrl()
  if (!directorBase) return false
  const adoptPath = `/api/sessions/${encodeURIComponent(newSessionId)}/adopt-duplicate`
  const entitlement = await deps.directorEntitlementHeader({ userId, path: adoptPath })
  if (!entitlement) return false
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
    if (adoptResp.ok) return true
    if (adoptResp.status !== 404) {
      log('warn', `director_adopt_status_${adoptResp.status}`)
    }
  } catch {
    log('warn', 'director_adopt_unreachable')
  }
  return false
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

  // 1. Studio source session ownership + slot match + non-evictable foreign-owner guard.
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

  const trimmedLayoutBase = layoutBase.replace(/\/+$/, '')

  // 2. Positive authoritative Layout ownership proof: mint an edit-scoped viewer ticket first.
  //    Layout's /viewer-ticket?scope=edit enforces canonical owner_user_id == userId (403 on mismatch or unowned).
  //    Never fall back to calling /duplicate with X-Layout-Service-Token.
  let ticketResponse: Response
  try {
    ticketResponse = await deps.fetch(
      `${trimmedLayoutBase}/api/presentations/${encodeURIComponent(presentationId)}/viewer-ticket?scope=edit`,
      {
        method: 'POST',
        headers: {
          'X-Layout-Service-Token': layoutToken,
          'X-Deckster-User-Id': userId,
        },
        cache: 'no-store',
      },
    )
  } catch {
    log('error', 'layout_ticket_unreachable')
    return layoutError(502, 'layout_unreachable', 'unreachable')
  }

  const ticketBody = await readJsonSafe(ticketResponse)
  if (!ticketResponse.ok) {
    if (ticketResponse.status === 403) {
      log('refused', 'layout_owner_refused')
      return { status: 404, body: { error: 'duplicate_not_allowed' } }
    }
    if (ticketResponse.status === 404) {
      const detail = typeof ticketBody?.detail === 'string' ? ticketBody.detail : ''
      if (/presentation not found/i.test(detail)) {
        return layoutError(404, 'source_missing', 'source_missing')
      }
      log('refused', 'layout_owner_check_unavailable')
      return layoutError(503, 'layout_owner_check_unavailable', 'unavailable')
    }
    log('error', `layout_ticket_status_${ticketResponse.status}`)
    return layoutError(502, 'layout_owner_check_failed', 'failed')
  }

  const viewerTicket = typeof ticketBody?.ticket === 'string' ? ticketBody.ticket.trim() : ''
  if (!viewerTicket) {
    log('error', 'layout_ticket_missing')
    return layoutError(502, 'layout_owner_check_failed', 'failed')
  }

  const sourceLabel = parsed.shownTitle || (typeof sourceSession.title === 'string' && sourceSession.title.trim()) || 'Untitled Presentation'
  const copyTitle = duplicateTitle(sourceLabel)
  const operationId = parsed.operationId ?? deps.newId()
  const newSessionId = parsed.operationId
    ? deriveCopySessionId(userId, sourceSession.id, presentationId, parsed.operationId)
    : deps.newId()

  // 3. Call Layout /duplicate with X-Layout-Viewer-Ticket ONLY (no X-Layout-Service-Token or X-Deckster-User-Id).
  let layoutResponse: Response
  try {
    layoutResponse = await deps.fetch(
      `${trimmedLayoutBase}/api/presentations/${encodeURIComponent(presentationId)}/duplicate`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Layout-Viewer-Ticket': viewerTicket,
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
    if (layoutResponse.status === 403) {
      log('refused', 'layout_duplicate_refused')
      return { status: 404, body: { error: 'duplicate_not_allowed' } }
    }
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

  const presentationUrl = copyViewerUrl(trimmedLayoutBase, layoutBody, copyId)
  const slideCount =
    typeof layoutBody.slide_count === 'number' && Number.isInteger(layoutBody.slide_count) && layoutBody.slide_count >= 0
      ? layoutBody.slide_count
      : (sourceSession.slideCount ?? 0)
  const currentStage = stageForSlot(resolvedSlot, sourceSession.currentStage)
  const layoutReused = layoutBody.reused === true
  const responseSlot: DeckSlot = resolvedSlot === 'blank' ? 'strawman' : resolvedSlot

  // 4. Idempotent Studio ChatSession reuse (sequential, transient-failure recovery, & concurrent P2002 retries).
  const completedResponse = async (session: Record<string, unknown>): Promise<ServerDuplicateDeckResponse> => {
    const directorAdopted = await tryDirectorAdopt({ deps, newSessionId, userId, copyId, log })
    return {
      status: 200,
      body: {
        ok: true,
        sessionId: newSessionId,
        title: typeof session.title === 'string' && session.title ? session.title : copyTitle,
        slot: responseSlot,
        presentationId: copyId,
        presentationUrl,
        slideCount: typeof session.slideCount === 'number' ? session.slideCount : slideCount,
        currentStage: typeof session.currentStage === 'number' ? session.currentStage : currentStage,
        reused: true,
        directorAdopted,
        session,
      },
    }
  }

  let createdByThisCall = false
  try {
    let existing = await deps.findExistingCopySession(newSessionId, userId)
    if (existing && isCompletedCopySession(existing, resolvedSlot, copyId)) {
      return await completedResponse(existing)
    }
    if (existing && !isIncompleteCopySession(existing)) {
      log('refused', 'duplicate_session_conflict')
      return { status: 409, body: { ok: false, error: 'duplicate_session_conflict' } }
    }

    let reusedSession = Boolean(existing)
    if (!existing) {
      try {
        await deps.createCopySession({
          sessionId: newSessionId,
          userId,
          title: copyTitle,
        })
        createdByThisCall = true
      } catch (createErr) {
        if (!isUniqueConstraintError(createErr)) throw createErr
        // Concurrent retry lost the unique-ID race: NEVER soft-delete the winning session.
        const raced = await deps.findExistingCopySession(newSessionId, userId)
        if (!raced) {
          log('refused', 'duplicate_session_conflict')
          return { status: 409, body: { ok: false, error: 'duplicate_session_conflict' } }
        }
        if (isCompletedCopySession(raced, resolvedSlot, copyId)) {
          return await completedResponse(raced)
        }
        if (!isIncompleteCopySession(raced)) {
          log('refused', 'duplicate_session_conflict')
          return { status: 409, body: { ok: false, error: 'duplicate_session_conflict' } }
        }
        existing = raced
        reusedSession = true
      }
    }

    const finalizedSession = await deps.finalizeCopySession({
      sessionId: newSessionId,
      userId,
      title: copyTitle,
      slot: resolvedSlot,
      presentationId: copyId,
      presentationUrl,
      currentStage,
      slideCount,
      lastMessageAt: deps.now(),
      copiedFrom: { sessionId: sourceSession.id, title: sourceLabel },
    })
    if (!finalizedSession) {
      // Atomic incomplete-only finalize matched 0 rows: distinguish competing active completion
      // (return 200 reused:true with 0 writes) from owner-deleted completed deck or conflict (409).
      const afterRace = await deps.findExistingCopySession(newSessionId, userId)
      if (afterRace && isCompletedCopySession(afterRace, resolvedSlot, copyId)) {
        return await completedResponse(afterRace)
      }
      log('refused', 'duplicate_session_conflict')
      return { status: 409, body: { ok: false, error: 'duplicate_session_conflict' } }
    }

    const directorAdopted = await tryDirectorAdopt({ deps, newSessionId, userId, copyId, log })

    return {
      status: 200,
      body: {
        ok: true,
        sessionId: newSessionId,
        title: copyTitle,
        slot: responseSlot,
        presentationId: copyId,
        presentationUrl,
        slideCount,
        currentStage,
        reused: layoutReused || reusedSession,
        directorAdopted,
        session: finalizedSession,
      },
    }
  } catch {
    // Re-check shared session state before any cleanup: if a concurrent retry already completed
    // this exact copy session, preserve it and return 200 instead of deleting a live deck.
    let current: Record<string, unknown> | null = null
    try {
      current = await deps.findExistingCopySession(newSessionId, userId)
    } catch {
      current = null
    }
    if (current && isCompletedCopySession(current, resolvedSlot, copyId)) {
      return await completedResponse(current)
    }

    let sessionCleanup: 'removed' | 'failed' = 'removed'
    if (createdByThisCall && (!current || isIncompleteCopySession(current))) {
      let cleaned = false
      try {
        cleaned = await deps.softDeleteSession(newSessionId, userId)
      } catch {
        cleaned = false
      }
      if (!cleaned) {
        // Atomic incomplete-only updateMany matched 0 rows: re-read once in case a concurrent
        // retry finalized the session in the narrow window between read and updateMany.
        let afterSoftDelete: Record<string, unknown> | null = null
        try {
          afterSoftDelete = await deps.findExistingCopySession(newSessionId, userId)
        } catch {
          afterSoftDelete = null
        }
        if (afterSoftDelete && isCompletedCopySession(afterSoftDelete, resolvedSlot, copyId)) {
          return await completedResponse(afterSoftDelete)
        }
        sessionCleanup = 'failed'
      }
    }
    log('error', 'session_persist_failed')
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
