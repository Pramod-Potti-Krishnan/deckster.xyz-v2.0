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
