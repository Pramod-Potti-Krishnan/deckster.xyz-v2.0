/**
 * Server-only handler behind /api/studio/knowledge-hide-names (WP-7b, KN-17; switch NEXT_PUBLIC_STUDIO_KNOWLEDGE_HIDE_NAMES, default off). Never import from client components.
 * It sets and reads Layout's `hide_doc_names` for the signed-in person's own chat: PUT /api/presentations/{id} { hide_doc_names }, read back as `metadata.hide_doc_names` from GET /api/presentations/{id}.
 * Auth is the pattern Studio's server-side Duplicate Deck already uses to reach Layout (lib/studio-duplicate-deck-server.ts) and adds no token kind: the DB-verified session user owns the chat
 * (Studio's own check), Layout's existing edit-scope viewer ticket (POST /viewer-ticket?scope=edit with X-Layout-Service-Token and X-Deckster-User-Id; Layout enforces the deck's owner) is minted, and the
 * deck calls carry X-Layout-Viewer-Ticket only. The ticket never reaches the browser. Nothing is logged (never a title, a name or a ticket). Answers are an explicit allow-list: { hide } and { hide, saved }.
 * Off: 404 before anything is read or fetched. Layout ignoring the field (its own switch off) is not an error: the read-back says so and `saved` is false.
 */
import { presentationIdFromUrl } from '@/lib/studio-duplicate-deck'
import { studioKnowledgeHideNamesOn } from '@/lib/studio-knowledge-hide-names'

const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,254}$/
const MAX_DECK_BYTES = 24 * 1024 * 1024
const TIMEOUT_MS = 10_000

export interface HideNamesSession {
  userId: string
  status?: string | null
  finalPresentationId?: string | null
  finalPresentationUrl?: string | null
  strawmanPresentationId?: string | null
  strawmanPreviewUrl?: string | null
  blankPresentationId?: string | null
  blankPresentationUrl?: string | null
}

export interface HideNamesDeps {
  verifyUserId: () => Promise<string | null>
  findSession: (sessionId: string) => Promise<HideNamesSession | null>
  layoutServiceToken: () => string | null
  layoutBaseUrl: () => string | null
  fetch: (input: string, init?: RequestInit) => Promise<Response>
}

export interface HideNamesResponse { status: number; body: Record<string, unknown> }

const fail = (status: number, error: string, error_code?: string): HideNamesResponse => ({ status, body: { error, ...(error_code ? { error_code } : {}) } })
const NOT_FOUND = () => fail(404, 'Not found')
const UNREACHABLE = () => fail(502, 'The deck could not be reached. Please try again.', 'LAYOUT_UNREACHABLE')

/** The deck ids this chat holds, newest slot first (final, then strawman, then blank), no repeats, at most three. */
export function sessionDeckIds(s: HideNamesSession): string[] {
  const out: string[] = []
  for (const [id, u] of [[s.finalPresentationId, s.finalPresentationUrl], [s.strawmanPresentationId, s.strawmanPreviewUrl], [s.blankPresentationId, s.blankPresentationUrl]] as const) {
    const v = (typeof id === 'string' && id.trim()) || presentationIdFromUrl(u) || ''
    if (v && ID_PATTERN.test(v) && !out.includes(v)) out.push(v)
  }
  return out.slice(0, 3)
}

/** The deck's own setting: metadata.hide_doc_names (top level too, as Layout reads it), true or "true"; anything else is false. */
export function hideFromDeck(deck: unknown): boolean {
  if (!deck || typeof deck !== 'object') return false
  const d = deck as Record<string, unknown>
  for (const holder of [d.metadata, d]) {
    if (holder && typeof holder === 'object' && 'hide_doc_names' in (holder as Record<string, unknown>)) {
      const v = (holder as Record<string, unknown>).hide_doc_names
      return v === true || v === 'true'
    }
  }
  return false
}

class Unusable extends Error {}

async function readCapped(res: Response): Promise<unknown> {
  if (Number(res.headers.get('content-length')) > MAX_DECK_BYTES) throw new Unusable()
  const reader = res.body?.getReader()
  if (!reader) return null
  const chunks: Uint8Array[] = []
  let bytes = 0
  while (true) {
    const chunk = await reader.read()
    if (chunk.done) break
    bytes += chunk.value.byteLength
    if (bytes > MAX_DECK_BYTES) { await reader.cancel().catch(() => {}); throw new Unusable() }
    chunks.push(chunk.value)
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')) } catch { return null }
}

export async function handleHideNames(method: 'GET' | 'PUT', input: { sessionId: unknown; hide?: unknown }, deps: HideNamesDeps): Promise<HideNamesResponse> {
  if (!studioKnowledgeHideNamesOn()) return NOT_FOUND()
  const sessionId = input.sessionId
  if (typeof sessionId !== 'string' || !ID_PATTERN.test(sessionId)) return fail(400, 'That request could not be read.')
  if (method === 'PUT' && typeof input.hide !== 'boolean') return fail(400, 'That request could not be read.')

  let userId: string | null
  try { userId = await deps.verifyUserId() } catch { return fail(503, 'Please try again in a moment.') }
  if (!userId) return fail(401, 'Unauthorized')

  let session: HideNamesSession | null
  try { session = await deps.findSession(sessionId) } catch { return fail(503, 'Please try again in a moment.') }
  if (!session || session.status === 'deleted' || session.userId !== userId) return NOT_FOUND()
  const ids = sessionDeckIds(session)
  if (!ids.length) return fail(404, 'This chat has no deck to set this on yet.', 'NO_DECK')

  const token = deps.layoutServiceToken()
  let base: string | null = null
  try { base = deps.layoutBaseUrl() } catch { base = null }
  if (!token || !base) return fail(503, 'Sharing settings are not available just now.', 'NOT_CONFIGURED')
  const root = base.replace(/\/+$/, '')

  /** Layout's own owner check, as an edit ticket for one deck. null = no ticket (not the owner, no such deck, or Layout would not say). */
  const ticketFor = async (id: string): Promise<string | null> => {
    const res = await deps.fetch(`${root}/api/presentations/${encodeURIComponent(id)}/viewer-ticket?scope=edit`, {
      method: 'POST', cache: 'no-store', headers: { 'X-Layout-Service-Token': token, 'X-Deckster-User-Id': userId as string }, signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    if (!res.ok) return null
    const body = await res.json().catch(() => null)
    const t = body && typeof body === 'object' ? (body as { ticket?: unknown }).ticket : null
    return typeof t === 'string' && t.trim() ? t.trim() : null
  }
  const deckUrl = (id: string) => `${root}/api/presentations/${encodeURIComponent(id)}`
  const readBack = async (id: string, ticket: string): Promise<boolean> => {
    const res = await deps.fetch(deckUrl(id), { method: 'GET', cache: 'no-store', headers: { 'X-Layout-Viewer-Ticket': ticket }, signal: AbortSignal.timeout(TIMEOUT_MS) })
    if (!res.ok) throw new Unusable()
    const deck = await readCapped(res)
    if (!deck || typeof deck !== 'object') throw new Unusable()
    return hideFromDeck(deck)
  }

  try {
    if (method === 'GET') {
      const ticket = await ticketFor(ids[0])
      if (!ticket) return fail(404, 'That deck could not be read.', 'LAYOUT_NO_DECK')
      return { status: 200, body: { hide: await readBack(ids[0], ticket) } }
    }
    const want = input.hide as boolean
    let allOk = true
    let primary = false
    for (let i = 0; i < ids.length; i++) {
      const ticket = await ticketFor(ids[i])
      if (!ticket) { if (i === 0) return fail(404, 'That deck could not be changed.', 'LAYOUT_NO_DECK'); allOk = false; continue }
      const put = await deps.fetch(deckUrl(ids[i]), {
        method: 'PUT', cache: 'no-store', headers: { 'Content-Type': 'application/json', 'X-Layout-Viewer-Ticket': ticket }, body: JSON.stringify({ hide_doc_names: want }), signal: AbortSignal.timeout(TIMEOUT_MS),
      })
      if (put.status >= 500) return UNREACHABLE()
      const now = await readBack(ids[i], ticket) // Layout with its own switch off answers the PUT with a 4xx and keeps the old value: the read-back is the truth
      if (put.ok === false || now !== want) allOk = false
      if (i === 0) primary = now
    }
    return { status: 200, body: { hide: primary, saved: allOk && primary === want } }
  } catch {
    return UNREACHABLE()
  }
}
