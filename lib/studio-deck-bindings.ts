// PL-70 Step B2. Only server code with verified ownership may write bindings.
import type { PrismaClient } from '@prisma/client'
import { createLayoutViewerUrlPolicy } from '@/lib/layout-viewer-url-policy'

export const DECK_BINDING_SLOTS = ['blank', 'strawman', 'final'] as const
export type DeckBindingSlot = typeof DECK_BINDING_SLOTS[number]
export type DeckBindingSource = 'director_sync' | 'duplicate' | 'handoff' | 'backfill'
export type DeckBindings = Partial<Record<DeckBindingSlot, string>>
type BindingDb = Pick<PrismaClient, 'deckBinding'>
type BindingInput = {
  sessionId: string
  userId: string
  slot: DeckBindingSlot
  presentationId: string
  source: DeckBindingSource
}

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/
const ACCOUNT_ID = /^c[a-z0-9]{24}$/
const ADOPTION_KINDS = ['composer_adoption', 'stage_template_use', 'duplicate_adoption'] as const
const BINDING_SOURCES = ['director_sync', 'duplicate', 'handoff', 'backfill'] as const

export function isStudioDeckBindingsWriteEnabled(): boolean {
  return process.env.STUDIO_DECK_BINDINGS_WRITE_V1_ENABLED === 'true'
}

export function isDeckBindingPresentationId(value: unknown): value is string {
  return typeof value === 'string' && value.length === 36 && UUID.test(value)
}

export function isDeckBindingAccountId(value: unknown): value is string {
  return typeof value === 'string' && value.length === 25 && ACCOUNT_ID.test(value)
}

function isBindingSlot(value: string): value is DeckBindingSlot {
  return DECK_BINDING_SLOTS.some(slot => slot === value)
}

/** The caller supplies a verified server-origin deck and its owned Studio session. */
export async function upsertDeckBinding(db: BindingDb, input: BindingInput): Promise<void> {
  if (!isStudioDeckBindingsWriteEnabled()) return
  const { sessionId, userId, slot, presentationId, source } = input
  if (!sessionId || !isDeckBindingAccountId(userId) || !isBindingSlot(slot)
    || !isDeckBindingPresentationId(presentationId) || !BINDING_SOURCES.includes(source)) {
    throw new Error('deck_binding_invalid')
  }

  const ownedSession = { userId, status: { not: 'deleted' } }
  const where = { sessionId_slot: { sessionId, slot }, userId, session: ownedSession }
  const data = { presentationId, source, boundAt: new Date() }
  try {
    await db.deckBinding.upsert({
      where,
      create: { ...data, userId, slot, session: { connect: { id: sessionId, ...ownedSession } } },
      update: data,
    })
  } catch (error) {
    // Concurrent inserts can race because the upsert checks the related owner.
    // A retry can update only a row still owned by the same active session.
    if (!error || typeof error !== 'object' || !('code' in error) || error.code !== 'P2002') throw error
    await db.deckBinding.update({ where, data })
  }
}

export async function resolveDeckBindings(db: BindingDb, sessionId: string, userId: string): Promise<DeckBindings> {
  if (!isStudioDeckBindingsWriteEnabled() || !isDeckBindingAccountId(userId)) return {}
  const rows = await db.deckBinding.findMany({
    where: { sessionId, userId, session: { userId, status: { not: 'deleted' } } },
    select: { slot: true, presentationId: true },
  })
  const bindings: DeckBindings = {}
  for (const { slot, presentationId } of rows) {
    if (isBindingSlot(slot) && isDeckBindingPresentationId(presentationId)) bindings[slot] = presentationId
  }
  return bindings
}

const VIEWER_URL_FIELDS = {
  blank: 'blankPresentationUrl',
  strawman: 'strawmanPreviewUrl',
  final: 'finalPresentationUrl',
} as const
type ViewerUrlField = typeof VIEWER_URL_FIELDS[DeckBindingSlot]

export function deriveViewerUrlsFromBindings(
  bindings: DeckBindings, layoutUrl: string,
): Record<ViewerUrlField, string | null> {
  const { configuredOrigin } = createLayoutViewerUrlPolicy(layoutUrl)
  const urlFor = (id: string | undefined) => configuredOrigin && isDeckBindingPresentationId(id)
    ? configuredOrigin + '/p/' + id
    : null
  return {
    [VIEWER_URL_FIELDS.blank]: urlFor(bindings.blank),
    [VIEWER_URL_FIELDS.strawman]: urlFor(bindings.strawman),
    [VIEWER_URL_FIELDS.final]: urlFor(bindings.final),
  }
}

type DeckEvidence = {
  userId: string
  sessionId: string
  presentationId: string
  viewerUrl?: string | null
}

type BackfillAdoption = DeckEvidence & {
  kind: typeof ADOPTION_KINDS[number]
  // Result of the source-specific server receipt verification, from the offline
  // evidence reader. Raw receipts and client claims cannot supply this status.
  status: 'verified' | 'invalid'
}

type BackfillCandidate = DeckEvidence & {
  slot: DeckBindingSlot
  authUserId: string | null
  layoutOwnerUserId: string | null
  directorSession: DeckEvidence | null
  adoptions: readonly BackfillAdoption[]
  studioPointers: readonly (DeckEvidence & { status: string })[]
}

type BackfillReason = 'account_mismatch' | 'deck_invalid' | 'owner_conflict' | 'director_evidence_missing'
  | 'director_evidence_conflict' | 'adoption_missing' | 'adoption_conflict' | 'studio_evidence_conflict'
type BackfillDecision = { eligible: true } | { eligible: false; reason: BackfillReason }

function viewerPresentationId(url: string, origins: readonly string[]): string | null {
  if (/[\u0000-\u0020\u007f?#\\]/.test(url)) return null
  // Match the raw path before parsing the origin so URL path normalization
  // cannot turn a malformed path into valid evidence.
  const match = /^(?:(https?:\/\/[^/]+))?\/p\/([^/]+)$/.exec(url)
  if (!match || !isDeckBindingPresentationId(match[2])) return null
  if (match[1]) {
    const { configuredOrigin } = createLayoutViewerUrlPolicy(match[1])
    if (!configuredOrigin || !origins.includes(configuredOrigin)) return null
  }
  return match[2]
}

/** Offline eligibility only. Every refusal is a fixed code for counts-only reporting. */
export function evaluateBackfillCandidate(
  candidate: BackfillCandidate, allowedLayoutOrigins: readonly string[],
): BackfillDecision {
  const { authUserId, userId, sessionId, slot, presentationId, layoutOwnerUserId, directorSession, adoptions, studioPointers } = candidate
  const reject = (reason: BackfillReason): BackfillDecision => ({ eligible: false, reason })
  if (!isDeckBindingAccountId(userId) || authUserId !== userId) return reject('account_mismatch')
  if (!sessionId || !isBindingSlot(slot) || !isDeckBindingPresentationId(presentationId)) return reject('deck_invalid')
  if (layoutOwnerUserId !== null && layoutOwnerUserId !== userId) return reject('owner_conflict')

  const agrees = (row: DeckEvidence) => row.userId === userId && row.sessionId === sessionId
    && row.presentationId === presentationId
    && (row.viewerUrl == null || viewerPresentationId(row.viewerUrl, allowedLayoutOrigins) === presentationId)

  if (!agrees(candidate)) return reject('deck_invalid')
  if (!directorSession) return reject('director_evidence_missing')
  if (!agrees(directorSession)) return reject('director_evidence_conflict')
  if (adoptions.length === 0) return reject('adoption_missing')
  if (adoptions.some(row => !ADOPTION_KINDS.includes(row.kind) || row.status !== 'verified'
    || !row.viewerUrl || !agrees(row))) return reject('adoption_conflict')
  if (studioPointers.some(row => row.status === 'deleted' || !agrees(row))) return reject('studio_evidence_conflict')
  return { eligible: true }
}

// PL-70 B3a START (STUDIO_DECK_BINDINGS_SHADOW_V1_ENABLED / STUDIO_DECK_BINDINGS_V1_ENABLED, both default off)
// Step B slice B3a: the server consumers read the deck ids from DeckBinding. Off (the default) every consumer returns before it touches db.deckBinding and answers exactly as it did;
// shadow reads the binding next to the legacy ChatSession column, logs only a closed reason + route + slot, and answers with the legacy value; enforce answers with the binding or, with no binding, with nothing (never the untrusted column).
export const DECK_BINDINGS_SHADOW_FLAG = 'STUDIO_DECK_BINDINGS_SHADOW_V1_ENABLED'
export const DECK_BINDINGS_ENFORCE_FLAG = 'STUDIO_DECK_BINDINGS_V1_ENABLED'
const DECK_BINDINGS_WRITE_FLAG = 'STUDIO_DECK_BINDINGS_WRITE_V1_ENABLED'
type FlagEnv = Record<string, string | undefined> | null | undefined
export type DeckBindingsReadMode = 'off' | 'shadow' | 'enforce'
type BindingReadDb = { deckBinding: Pick<PrismaClient['deckBinding'], 'findFirst'> }
type BindingBatchDb = { deckBinding: Pick<PrismaClient['deckBinding'], 'findMany'> }

/** Exactly the string "true" and nothing looser; no env at all is off. */
const flagIsTrue = (env: FlagEnv, name: string): boolean => !!env && typeof env === 'object' && env[name] === 'true'
export function isStudioDeckBindingsShadowEnabled(env: FlagEnv = process.env): boolean { return flagIsTrue(env, DECK_BINDINGS_SHADOW_FLAG) }
export function isStudioDeckBindingsEnforceEnabled(env: FlagEnv = process.env): boolean { return flagIsTrue(env, DECK_BINDINGS_ENFORCE_FLAG) }

/** The routes and reasons a log line may name: closed lists, so no request value ever reaches a line. */
export const DECK_BINDING_ROUTES = ['sessions.get', 'sessions.patch', 'api_hardening', 'publish.create', 'publish.rotate', 'publish.by_session', 'narration.manifest', 'narration.render', 'narration.script', 'narration.segment'] as const
export type DeckBindingRoute = typeof DECK_BINDING_ROUTES[number]
export const DECK_BINDING_LOG_REASONS = ['missing_binding', 'binding_mismatch', 'foreign_binding_only', 'pointer_server_owned', 'lookup_failed', 'enforce_requires_write_flag'] as const
export type DeckBindingLogReason = typeof DECK_BINDING_LOG_REASONS[number]

/**
 * One line: the prefix, the mode, the route, the slot and the reason, each from a closed list; `n` is a count (only a plain non-negative integer is written, anything else is dropped, never echoed);
 * `keys` is the PATCH key-name label the session guard builds from its own closed labels. Never an id, a user, an e-mail, a slug or a URL.
 */
export function deckBindingLogLine(entry: { mode?: 'shadow' | 'enforce'; route?: DeckBindingRoute; slot?: DeckBindingSlot; reason: DeckBindingLogReason; n?: number; keys?: string }): string {
  const mode = entry.mode === 'enforce' ? 'enforce' : 'shadow'
  const parts = ['[deck-bindings ' + mode + ']', 'mode=' + mode]
  if ((DECK_BINDING_ROUTES as readonly string[]).includes(entry.route as string)) parts.push('route=' + entry.route)
  if (typeof entry.slot === 'string' && isBindingSlot(entry.slot)) parts.push('slot=' + entry.slot)
  parts.push('reason=' + ((DECK_BINDING_LOG_REASONS as readonly string[]).includes(entry.reason) ? entry.reason : 'lookup_failed'))
  if (typeof entry.n === 'number' && Number.isSafeInteger(entry.n) && entry.n >= 0) parts.push('n=' + entry.n)
  if (typeof entry.keys === 'string' && /^[A-Za-z0-9,()]{1,400}$/.test(entry.keys)) parts.push('keys=' + entry.keys)
  return parts.join(' ')
}
export function noteDeckBindingShadow(entry: Parameters<typeof deckBindingLogLine>[0]): void {
  try { console.warn(deckBindingLogLine(entry)) } catch { /* a log that cannot be written never changes an answer */ }
}

let enforceNeedsWriteNoted = false
/**
 * off unless a flag is exactly "true". Enforce needs BOTH the enforce flag and the existing WRITE flag (bindings exist only once the write paths and the backfill have filled the table): the enforce flag without
 * WRITE degrades to shadow, with ONE closed-reason line per process. Rollout order: WRITE on, verified backfill, SHADOW soak (counting lookup_failed), then the enforce flag.
 */
export function deckBindingsReadMode(env: FlagEnv = process.env): DeckBindingsReadMode {
  if (isStudioDeckBindingsEnforceEnabled(env)) {
    if (flagIsTrue(env, DECK_BINDINGS_WRITE_FLAG)) return 'enforce'
    if (!enforceNeedsWriteNoted) { enforceNeedsWriteNoted = true; noteDeckBindingShadow({ reason: 'enforce_requires_write_flag' }) }
    return 'shadow'
  }
  return isStudioDeckBindingsShadowEnabled(env) ? 'shadow' : 'off'
}

/** A failed binding read throws ONE fixed error: the database's own error can quote the query (the ids in it), and a route logs the error it catches. */
async function bindingRead<T>(read: () => Promise<T>): Promise<T> {
  try { return await read() } catch { throw new Error('deck_binding_lookup_failed') }
}

/** What a shadow read says about the legacy value next to the binding: null when they agree (both absent counts as agreeing). */
function shadowReason(legacy: string | null | undefined, bound: string | null): 'missing_binding' | 'binding_mismatch' | null {
  const legacyId = typeof legacy === 'string' && legacy !== '' ? legacy : null
  if (legacyId === bound) return null
  return bound === null ? 'missing_binding' : 'binding_mismatch'
}

/** The bound id of one slot of one ACTIVE session of this user, or null. A malformed row is no binding. */
async function readBoundSlot(db: BindingReadDb, sessionId: string, userId: string, slot: DeckBindingSlot): Promise<string | null> {
  if (typeof sessionId !== 'string' || sessionId === '' || !isDeckBindingAccountId(userId) || !isBindingSlot(slot)) return null
  const row = await bindingRead(() => db.deckBinding.findFirst({
    where: { sessionId, userId, slot, session: { userId, status: { not: 'deleted' } } },
    select: { presentationId: true },
  }))
  return row && isDeckBindingPresentationId(row.presentationId) ? row.presentationId : null
}

/**
 * The deck id one slot of a session answers with. off: the legacy value, no read. shadow: the binding is read and compared (a closed reason is logged on a difference; a failed read logs lookup_failed and is NEVER a match),
 * the legacy value is returned. enforce: the binding, or null when there is none (fail closed, never the untrusted ChatSession column); a failed read throws, it is not a pass.
 */
export async function resolveAuthoritativeSlotPresentationId(
  db: BindingReadDb,
  args: { sessionId: string; userId: string; slot: DeckBindingSlot; legacyPresentationId: string | null | undefined; route: DeckBindingRoute; mode?: DeckBindingsReadMode },
): Promise<string | null> {
  const mode = args.mode ?? deckBindingsReadMode()
  const legacy = args.legacyPresentationId ?? null
  if (mode === 'off') return legacy
  if (mode === 'shadow') {
    try {
      const reason = shadowReason(legacy, await readBoundSlot(db, args.sessionId, args.userId, args.slot))
      if (reason) noteDeckBindingShadow({ route: args.route, slot: args.slot, reason })
    } catch {
      noteDeckBindingShadow({ route: args.route, slot: args.slot, reason: 'lookup_failed' })
    }
    return legacy
  }
  try {
    return await readBoundSlot(db, args.sessionId, args.userId, args.slot)
  } catch (error) {
    noteDeckBindingShadow({ mode: 'enforce', route: args.route, slot: args.slot, reason: 'lookup_failed' })
    throw error
  }
}

/** All bindings of this user's active sessions in ONE query (no N+1). Sessions with no binding are absent from the map. */
export async function resolveDeckBindingsBatch(db: BindingBatchDb, userId: string, sessionIds: readonly string[]): Promise<Map<string, DeckBindings>> {
  const bySession = new Map<string, DeckBindings>()
  const ids = [...new Set(sessionIds.filter((id): id is string => typeof id === 'string' && id !== ''))]
  if (!isDeckBindingAccountId(userId) || ids.length === 0) return bySession
  const rows = await bindingRead(() => db.deckBinding.findMany({
    where: { userId, sessionId: { in: ids }, session: { userId, status: { not: 'deleted' } } },
    select: { sessionId: true, slot: true, presentationId: true },
  }))
  for (const { sessionId, slot, presentationId } of rows) {
    if (isBindingSlot(slot) && isDeckBindingPresentationId(presentationId)) bySession.set(sessionId, { ...bySession.get(sessionId), [slot]: presentationId })
  }
  return bySession
}

/** The id of this user's active session whose bound final deck is `presentationId`, or null. */
export async function findOwnedSessionByBoundFinalPresentation(db: BindingReadDb, userId: string, presentationId: string): Promise<string | null> {
  if (!isDeckBindingAccountId(userId) || !isDeckBindingPresentationId(presentationId)) return null
  const row = await bindingRead(() => db.deckBinding.findFirst({
    where: { userId, slot: 'final', presentationId, session: { userId, status: { not: 'deleted' } } },
    select: { sessionId: true },
  }))
  return row && typeof row.sessionId === 'string' && row.sessionId !== '' ? row.sessionId : null
}

/** Does ANOTHER user's binding record this deck? An existence query, never a list of foreign rows. A deck id that is not a canonical id is in no binding. */
export async function hasForeignDeckBindingOwner(db: BindingReadDb, userId: string, presentationId: string): Promise<boolean> {
  if (!isDeckBindingPresentationId(presentationId)) return false
  const row = await bindingRead(() => db.deckBinding.findFirst({ where: { presentationId, userId: { not: userId } }, select: { sessionId: true } }))
  return Boolean(row)
}

type ListedSession = {
  id: string
  blankPresentationId: string | null
  blankPresentationUrl: string | null
  strawmanPreviewUrl: string | null
  finalPresentationUrl: string | null
}
const idOfLegacyUrl = (url: string | null | undefined): string | null => (typeof url === 'string' ? /\/p\/([^/?#]+)/.exec(url)?.[1] ?? null : null)

/**
 * GET /api/sessions: the rows with their pointer fields. off: the rows, untouched, no read. shadow: ONE batch read; the differences are counted and logged as ONE closed line per request per (slot, reason) with
 * the count n (at most six lines, whatever the page size), the rows untouched (a failed read logs ONE lookup_failed line).
 * enforce: ONE batch read and the pointer fields come from the bindings only (an unbound slot is null, so a stale or foreign URL is never sent); a failed read throws (the route answers its own 500).
 */
export async function applyDeckBindingsToSessionList<T extends ListedSession>(
  db: BindingBatchDb, userId: string, rows: T[], layoutUrl: string, mode: DeckBindingsReadMode = deckBindingsReadMode(),
): Promise<T[]> {
  if (mode === 'off') return rows
  if (mode === 'shadow') {
    try {
      const bySession = await resolveDeckBindingsBatch(db, userId, rows.map(row => row.id))
      const counts = new Map<string, number>()
      for (const row of rows) {
        const bound = bySession.get(row.id) ?? {}
        const legacy: Record<DeckBindingSlot, string | null> = { blank: row.blankPresentationId ?? idOfLegacyUrl(row.blankPresentationUrl), strawman: idOfLegacyUrl(row.strawmanPreviewUrl), final: idOfLegacyUrl(row.finalPresentationUrl) }
        for (const slot of DECK_BINDING_SLOTS) {
          const reason = shadowReason(legacy[slot], bound[slot] ?? null)
          if (reason) counts.set(slot + '|' + reason, (counts.get(slot + '|' + reason) ?? 0) + 1)
        }
      }
      for (const slot of DECK_BINDING_SLOTS) {
        for (const reason of ['missing_binding', 'binding_mismatch'] as const) {
          const n = counts.get(slot + '|' + reason)
          if (n) noteDeckBindingShadow({ route: 'sessions.get', slot, reason, n })
        }
      }
    } catch {
      noteDeckBindingShadow({ route: 'sessions.get', reason: 'lookup_failed' })
    }
    return rows
  }
  let bySession: Map<string, DeckBindings>
  try {
    bySession = await resolveDeckBindingsBatch(db, userId, rows.map(row => row.id))
  } catch (error) {
    noteDeckBindingShadow({ mode: 'enforce', route: 'sessions.get', reason: 'lookup_failed' })
    throw error
  }
  return rows.map(row => {
    const bound = bySession.get(row.id) ?? {}
    const urls = deriveViewerUrlsFromBindings(bound, layoutUrl)
    return { ...row, blankPresentationId: bound.blank ?? null, blankPresentationUrl: urls.blankPresentationUrl, strawmanPreviewUrl: urls.strawmanPreviewUrl, finalPresentationUrl: urls.finalPresentationUrl }
  })
}
// PL-70 B3a END
