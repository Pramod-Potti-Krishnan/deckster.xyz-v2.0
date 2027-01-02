/**
 * Building and tearing down a published deck's Q&A corpus.
 *
 * Core invariants:
 * - Freezes the SNAPSHOT (confirmed stripped of speaker notes, scripts, and
 *   hidden slides), never the editable source deck.
 * - Copies ONLY explicitly approved canonical `file-v1:<uuid>` uploads whose
 *   ownership and session mapping are verified against Researcher.
 * - Claims a fresh corpus version by conditional `version` increment BEFORE
 *   freezing, storing the claimed number in `qaCorpusVersion` with status
 *   `building`. Ordinary settings (like PDF/PPTX) increment `version` without
 *   disturbing `qaCorpusVersion`, while source edits, snapshot swaps, revokes,
 *   Questions Off, and rebuilds clear/supersede the claim atomically.
 * - Only a full successful `file-v1` freeze matching the exact expected sorted
 *   document ref set may commit `consent_ready`.
 */

import { prisma } from '@/lib/prisma'
import type { Tier } from '@/lib/quota/quota'
import { getPresentationJson } from '@/lib/publish/layout'
import {
  deleteQaCorpus,
  freezeQaCorpus,
  isQaBackendConfigured,
  listResearcherQaDocuments,
  type FreezeQaCorpusResult,
  type QaCostOwnerContext,
  type QaEmbeddingUsageRecord,
  type SelectedDocumentGroup,
} from '@/lib/publish/qa'

const MR_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,254}$/
const INTERNAL_TOKEN_RE = /^[\x21-\x7e]{1,512}$/

function isCostOwnerEnabled(): boolean {
  return typeof process !== 'undefined' && process.env?.STUDIO_COST_OWNER_ENABLED === 'true'
}

function cleanMrId(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  return MR_ID_RE.test(trimmed) ? trimmed : null
}

function hasValidCostOwner(costOwner: QaCostOwnerContext | null | undefined): boolean {
  if (!costOwner) return false
  const tok = typeof process !== 'undefined' && typeof process.env?.STUDIO_ROUTER_INTERNAL_TOKEN === 'string'
    ? process.env.STUDIO_ROUTER_INTERNAL_TOKEN
    : ''
  return (
    cleanMrId(costOwner.publisherUserId) !== null &&
    cleanMrId(costOwner.studioSessionId) !== null &&
    cleanMrId(costOwner.snapshotPresentationId) !== null &&
    INTERNAL_TOKEN_RE.test(tok)
  )
}

function embeddingUsageKey(record: Partial<QaEmbeddingUsageRecord> | null | undefined): string | null {
  if (!record || typeof record !== 'object') return null
  const op = cleanMrId(record.operation)
  const reqId = cleanMrId(record.request_id)
  if (!op || !reqId) return null
  if (!Number.isSafeInteger(record.version) || (record.version as number) <= 0) return null
  if (!Number.isSafeInteger(record.batch) || (record.batch as number) < 0) return null
  if (!Number.isSafeInteger(record.tokens) || (record.tokens as number) <= 0) return null
  return `qa_embed:${op}:v${record.version}:b${record.batch}:${reqId}`
}
import { resolveOwnedDeckUploadContext } from '@/lib/publish/qa-owner'

export type CorpusStatus =
  | 'none'
  | 'building'
  | 'consent_ready'
  | 'needs_rebuild'
  | 'slides_ready'
  | 'ready'
  | 'partial'
  | 'failed'

export const DOCUMENT_REF_PREFIX = 'file-v1:'
export const FREEZE_POLICY_VERSION = 'file-v1'

const CANONICAL_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const NUMBERED_CHUNK_SUFFIX = /#\d+$/

/** Only a full successful `file-v1` build (`consent_ready`) may serve answers. */
export function isCorpusUsable(status: string): boolean {
  return status === 'consent_ready'
}

/** Legacy build statuses that must defer until the owner explicitly rebuilds. */
export function isLegacyCorpusStatus(status: string): boolean {
  return status === 'ready' || status === 'partial' || status === 'slides_ready'
}

/** Strict canonical `file-v1:<lowercase UUID>` parser. Rejects legacy IDs, filenames, and `#N` suffixes. */
export function parseCanonicalDocumentRef(sourceRef: unknown): string | null {
  if (typeof sourceRef !== 'string' || !sourceRef.startsWith(DOCUMENT_REF_PREFIX)) {
    return null
  }
  const remainder = sourceRef.slice(DOCUMENT_REF_PREFIX.length)
  return CANONICAL_UUID_RE.test(remainder) ? remainder : null
}

export function isCanonicalDocumentRef(sourceRef: unknown): boolean {
  return parseCanonicalDocumentRef(sourceRef) !== null
}

export function canonicalDocumentRef(documentId: unknown): string | null {
  if (typeof documentId !== 'string') return null
  if (documentId !== documentId.trim()) return null
  const lower = documentId.toLowerCase()
  return CANONICAL_UUID_RE.test(lower) ? `${DOCUMENT_REF_PREFIX}${lower}` : null
}

/** Short display discriminator (8 hex chars) for separating same-name uploads. */
export function shortDocumentId(refOrUuid: string): string {
  const uuid = parseCanonicalDocumentRef(refOrUuid) ?? refOrUuid.trim().toLowerCase()
  return uuid.slice(0, 8)
}

/** Strip a Researcher split-chunk suffix (`slide_2#1` -> `slide_2`). */
export function baseSlideSourceRef(sourceRef: string): string {
  return sourceRef.trim().replace(NUMBERED_CHUNK_SUFFIX, '')
}

/**
 * Expand denied refs so denying either a slide (`slide_2`) or any numbered chunk
 * (`slide_2#1`) denies the base slide and every numbered chunk of it.
 */
export function expandDeniedSlideRefs(refs: readonly string[]): string[] {
  const expanded = new Set<string>()
  for (const raw of refs) {
    const trimmed = raw.trim()
    if (!trimmed) continue
    expanded.add(trimmed)
    const base = baseSlideSourceRef(trimmed)
    if (base) expanded.add(base)
  }
  return [...expanded]
}

/**
 * Validate Researcher's freeze response under `file-v1` policy.
 * Rejects any response missing `policy === "file-v1"` or whose sorted
 * `copied_document_refs` does not match `expectedCopiedDocRefs` exactly
 * (including `[]` for slides-only builds).
 */
export function isValidFreezePolicyResponse(
  result: FreezeQaCorpusResult | null | undefined,
  expectedCopiedDocRefs: readonly string[]
): boolean {
  if (!result || result.status !== 'ready') return false
  if (result.policy !== FREEZE_POLICY_VERSION) return false
  if (!Array.isArray(result.copied_document_refs)) return false

  const actual = result.copied_document_refs
  if (actual.length !== expectedCopiedDocRefs.length) return false

  for (let i = 0; i < actual.length; i++) {
    const item = actual[i]
    if (!isCanonicalDocumentRef(item)) return false
    if (i > 0 && actual[i - 1] >= item) return false // must be strictly sorted & deduplicated
    if (item !== expectedCopiedDocRefs[i]) return false
  }
  return true
}

const PRIVATE_SLIDE_KEYS = [
  'speaker_notes',
  'speakerNotes',
  'notes',
  'script',
  'script_compressed',
  'narration_pacing_hints',
  'narration_duration_seconds',
  'narration_extra_facts',
] as const

const PRIVATE_CONTENT_KEYS = [
  'speaker_notes',
  'speakerNotes',
  'notes',
  'script',
  'script_compressed',
  'narration_pacing_hints',
  'narration_duration_seconds',
  'narration_extra_facts',
] as const

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function isHiddenMarker(value: unknown): boolean {
  return value === true || value === 'true' || value === 'True' || value === 1
}

/**
 * Confirm that a fetched Layout snapshot JSON is a publish snapshot stripped of
 * private speaker notes, narration script fields, and hidden slides.
 */
export function isSnapshotStripped(presentation: unknown): boolean {
  if (!isPlainRecord(presentation)) return false
  const metadata = presentation.metadata
  if (!isPlainRecord(metadata) || metadata.source !== 'publish_snapshot') return false
  if (!Array.isArray(presentation.slides)) return false

  for (const slide of presentation.slides) {
    if (!isPlainRecord(slide)) return false
    if (isHiddenMarker(slide.hidden) || isHiddenMarker(slide.is_hidden)) return false
    for (const key of PRIVATE_SLIDE_KEYS) {
      if (Object.prototype.hasOwnProperty.call(slide, key) && slide[key] !== undefined) {
        return false
      }
    }
    if (isPlainRecord(slide.content)) {
      for (const key of PRIVATE_CONTENT_KEYS) {
        if (
          Object.prototype.hasOwnProperty.call(slide.content, key) &&
          slide.content[key] !== undefined
        ) {
          return false
        }
      }
    }
  }
  return true
}

export interface QaCorpusBuildClaim {
  corpusVersion: number
  snapshotPresentationId: string
  qaAutoAnswer: boolean
}

/**
 * Claim a fresh corpus build version atomically at request time BEFORE
 * scheduling background work.
 *
 * Uses a conditional increment of `version` and stores the incremented number
 * as `qaCorpusVersion` alongside `qaCorpusStatus = "building"`. On a legacy
 * deck (`ready` / `partial` / `slides_ready`), `qaAutoAnswer` omission is
 * treated as `false`. On ordinary rebuilds, the existing explicit `qaAutoAnswer`
 * setting is preserved unless explicitly supplied.
 */
export async function claimQaCorpusBuild(
  deckId: string,
  options?: {
    legacyAutoAnswer?: unknown
    explicitAutoAnswer?: boolean
  }
): Promise<QaCorpusBuildClaim | null> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const deck = await prisma.publishedDeck.findUnique({
      where: { id: deckId },
      select: {
        id: true,
        version: true,
        snapshotPresentationId: true,
        revokedAt: true,
        qaEnabled: true,
        qaCorpusStatus: true,
        qaAutoAnswer: true,
      },
    })
    if (!deck || deck.revokedAt || !deck.qaEnabled) return null

    const nextVersion = deck.version + 1
    const legacy = isLegacyCorpusStatus(deck.qaCorpusStatus)
    const nextAutoAnswer = legacy
      ? options?.legacyAutoAnswer === true
      : typeof options?.explicitAutoAnswer === 'boolean'
        ? options.explicitAutoAnswer
        : deck.qaAutoAnswer === true
    const shouldWriteAutoAnswer = legacy || typeof options?.explicitAutoAnswer === 'boolean'

    const started = await prisma.publishedDeck.updateMany({
      where: {
        id: deckId,
        version: deck.version,
        revokedAt: null,
        qaEnabled: true,
      },
      data: {
        version: { increment: 1 },
        qaCorpusStatus: 'building',
        qaCorpusVersion: nextVersion,
        ...(shouldWriteAutoAnswer ? { qaAutoAnswer: nextAutoAnswer } : {}),
      },
    })
    if (started.count > 0) {
      return {
        corpusVersion: nextVersion,
        snapshotPresentationId: deck.snapshotPresentationId,
        qaAutoAnswer: nextAutoAnswer,
      }
    }
  }
  return null
}

/**
 * Rebuild the corpus for a published deck.
 *
 * Accepts an already-claimed build token (claimed synchronously at request time)
 * or claims one on entry. Never throws and never returns a rejected promise.
 */
export async function refreshQaCorpus(
  deckId: string,
  preClaim?: QaCorpusBuildClaim
): Promise<CorpusStatus> {
  let claim: QaCorpusBuildClaim | null = preClaim ?? null
  try {
    if (!isQaBackendConfigured()) {
      if (claim) await setStatusIfClaimCurrent(deckId, claim, 'failed')
      return 'none'
    }

    if (!claim) {
      claim = await claimQaCorpusBuild(deckId)
      if (!claim) return 'none'
    }

    const deck = await prisma.publishedDeck.findUnique({
      where: { id: deckId },
      select: {
        id: true,
        userId: true,
        sessionId: true,
        snapshotPresentationId: true,
        revokedAt: true,
        qaEnabled: true,
        qaCorpusStatus: true,
        qaCorpusVersion: true,
        user: { select: { email: true, tier: true } },
      },
    })
    if (
      !deck ||
      deck.revokedAt ||
      !deck.qaEnabled ||
      deck.qaCorpusStatus !== 'building' ||
      deck.qaCorpusVersion !== claim.corpusVersion ||
      deck.snapshotPresentationId !== claim.snapshotPresentationId
    ) {
      return 'none'
    }

    // Verify deck + ChatSession ownership BEFORE touching snapshot or documents.
    const uploadCtx = await resolveOwnedDeckUploadContext({
      userId: deck.userId,
      sessionId: deck.sessionId,
      ownerEmail: deck.user?.email ?? null,
    })
    if (!uploadCtx.ok) {
      console.error('[Publish QA] deck/session ownership verification failed:', deckId, uploadCtx.reason)
      await setStatusIfClaimCurrent(deckId, claim, 'failed')
      return 'failed'
    }

    const costOwnerOn = isCostOwnerEnabled()
    const costOwner: QaCostOwnerContext | null = costOwnerOn
      ? {
          publisherUserId: uploadCtx.ownerUserId,
          // Strictly the Studio ChatSession ID (never any legacy private file session).
          studioSessionId: deck.sessionId,
          snapshotPresentationId: claim.snapshotPresentationId,
          traceId: `qa-freeze:${deck.id}:v${claim.corpusVersion}`,
        }
      : null
    if (costOwnerOn && !hasValidCostOwner(costOwner)) {
      console.error('[Publish QA] missing verified cost owner context for corpus freeze:', deckId)
      await setStatusIfClaimCurrent(deckId, claim, 'failed')
      return 'failed'
    }

    // Background work keeps the 30-second Layout read timeout.
    const presentation = await getPresentationJson(claim.snapshotPresentationId)
    if (!presentation || !isSnapshotStripped(presentation)) {
      console.error(
        '[Publish QA] snapshot unavailable or not confirmed stripped of private notes/script:',
        deckId
      )
      await setStatusIfClaimCurrent(deckId, claim, 'failed')
      return 'failed'
    }

    // Read all stored source rows for this deck:
    // - Slide denials (`sourceKind === 'deck' && allowedForQa === false`)
    // - Explicit canonical document approvals (`sourceKind === 'document' && allowedForQa === true && file-v1:<uuid>`)
    // Ignore all unversioned document rows and unknown kinds. Missing slide rows stay allowed.
    const storedRows = await prisma.publishedDeckSource.findMany({
      where: { publishedDeckId: deckId },
      select: { sourceRef: true, sourceKind: true, allowedForQa: true },
    })

    const deniedSlides: string[] = []
    const approvedDocRefSet = new Set<string>()
    for (const row of storedRows) {
      const kind = (row.sourceKind || '').trim().toLowerCase()
      if (kind === 'deck') {
        if (!row.allowedForQa) deniedSlides.push(row.sourceRef)
      } else if (kind === 'document') {
        if (row.allowedForQa === true && isCanonicalDocumentRef(row.sourceRef)) {
          approvedDocRefSet.add(row.sourceRef)
        }
      }
    }

    let selectedDocuments: SelectedDocumentGroup[] = []
    let expectedCopiedDocRefs: string[] = []

    if (approvedDocRefSet.size > 0) {
      // Intersect explicit Yes rows with live verified uploads from Researcher.
      // On ANY lookup failure leave automatic replies unavailable; never substitute a wider list.
      let inventory
      try {
        inventory = await listResearcherQaDocuments({
          sessionIds: uploadCtx.sessionIds,
          ownerUserId: uploadCtx.ownerUserId,
          ownerEmail: uploadCtx.ownerEmail,
          ...(costOwner ? { costOwner } : {}),
        })
      } catch (error) {
        console.error('[Publish QA] verified upload lookup failed during freeze:', deckId, error)
        await setStatusIfClaimCurrent(deckId, claim, 'failed')
        return 'failed'
      }

      // Resolve each canonical upload UUID to EXACTLY ONE verified session.
      const sessionByRef = new Map<string, Set<string>>()
      for (const doc of inventory.documents) {
        const ref = canonicalDocumentRef(doc.document_id)
        if (!ref || ref !== doc.source_ref) continue
        const sid = typeof doc.session_id === 'string' ? doc.session_id.trim() : ''
        if (!sid) continue
        let set = sessionByRef.get(ref)
        if (!set) {
          set = new Set<string>()
          sessionByRef.set(ref, set)
        }
        set.add(sid)
      }

      const bySession = new Map<string, Set<string>>()
      const expectedSet = new Set<string>()
      for (const ref of approvedDocRefSet) {
        const sessions = sessionByRef.get(ref)
        if (!sessions || sessions.size !== 1) continue
        const [sid] = [...sessions]
        const docUuid = parseCanonicalDocumentRef(ref)
        if (!docUuid) continue
        let ids = bySession.get(sid)
        if (!ids) {
          ids = new Set<string>()
          bySession.set(sid, ids)
        }
        ids.add(docUuid)
        expectedSet.add(ref)
      }

      selectedDocuments = [...bySession.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([session_id, ids]) => ({
          session_id,
          document_ids: [...ids].sort(),
        }))
      expectedCopiedDocRefs = [...expectedSet].sort()
    }

    const result = await freezeQaCorpus({
      qaCorpusId: deck.id,
      corpusVersion: claim.corpusVersion,
      presentation,
      selectedDocuments,
      ownerUserId: uploadCtx.ownerUserId,
      ownerEmail: uploadCtx.ownerEmail,
      excludedSourceRefs: expandDeniedSlideRefs(deniedSlides),
      ...(costOwner ? { costOwner } : {}),
    })

    if (costOwnerOn && Array.isArray(result.embedding_usage) && result.embedding_usage.length > 0) {
      await meterFreezeEmbeddingUsage(uploadCtx.ownerUserId, deck.user?.tier ?? null, deck.id, result.embedding_usage)
    }

    const nextStatus: CorpusStatus = isValidFreezePolicyResponse(result, expectedCopiedDocRefs)
      ? 'consent_ready'
      : 'failed'

    const committed = await prisma.publishedDeck.updateMany({
      where: {
        id: deckId,
        qaCorpusStatus: 'building',
        qaCorpusVersion: claim.corpusVersion,
        snapshotPresentationId: claim.snapshotPresentationId,
        revokedAt: null,
        qaEnabled: true,
      },
      data: {
        qaCorpusStatus: nextStatus,
        qaCorpusVersion: nextStatus === 'consent_ready' ? claim.corpusVersion : null,
      },
    })
    if (committed.count === 0) return 'none'
    return nextStatus
  } catch (error) {
    console.error('[Publish QA] corpus refresh failed:', deckId, error)
    if (claim) {
      await setStatusIfClaimCurrent(deckId, claim, 'failed').catch(() => {})
    }
    return 'failed'
  }
}

/**
 * Tear down the corpus for a deck being unpublished.
 */
export async function teardownQaCorpus(deckId: string): Promise<void> {
  try {
    if (!isQaBackendConfigured()) return
    await deleteQaCorpus(deckId)
    await prisma.publishedDeck
      .update({
        where: { id: deckId },
        data: { qaCorpusStatus: 'none', qaCorpusVersion: null },
      })
      .catch(() => {})
  } catch (error) {
    console.error('[Publish QA] corpus teardown failed:', deckId, error)
  }
}

async function meterFreezeEmbeddingUsage(
  ownerId: string,
  rawOwnerTier: string | null | undefined,
  deckId: string,
  records: readonly QaEmbeddingUsageRecord[]
): Promise<void> {
  if (typeof process !== 'undefined' && process.env?.WALLET_DEBIT_SOURCE === 'router') {
    return
  }
  const unique: Array<{ sourceRef: string; record: QaEmbeddingUsageRecord }> = []
  const seen = new Set<string>()
  for (const record of records) {
    if (record?.billed_by_router === true) continue
    const sourceRef = embeddingUsageKey(record)
    if (!sourceRef || seen.has(sourceRef)) continue
    seen.add(sourceRef)
    unique.push({ sourceRef, record })
  }
  if (unique.length === 0) return

  try {
    const [{ getQuotaStatus, fitsWithinCaps }, { tokensToUsdCents }, { debitWallet, recordPlanUsage, InsufficientFundsError }] =
      await Promise.all([
        import('@/lib/quota/quota'),
        import('@/lib/pricing/tokens'),
        import('@/lib/wallet'),
      ])
    const ownerTier = (rawOwnerTier || 'free') as Tier
    const quota = await getQuotaStatus(ownerId, ownerTier)
    const spent = { ...quota.spent }
    for (const { sourceRef, record } of unique) {
      const costCents = tokensToUsdCents(record.tokens)
      if (costCents <= 0) continue
      const common = {
        userId: ownerId,
        amountCents: costCents,
        tokens: record.tokens,
        sourceRef,
        metadata: {
          kind: 'deck_qa_embed',
          deckId,
          operation: record.operation,
          version: record.version,
          batch: record.batch,
          requestId: record.request_id,
        },
      }
      try {
        if (fitsWithinCaps(quota.caps, spent, costCents)) {
          await recordPlanUsage(common)
          spent.dailyCents += costCents
          spent.weeklyCents += costCents
          spent.monthlyCents += costCents
        } else {
          await debitWallet({ ...common, reason: 'token_usage' })
        }
      } catch (error) {
        if (error instanceof InsufficientFundsError) {
          console.warn('[Publish QA] wallet exhausted metering freeze embedding:', sourceRef)
          continue
        }
        console.error('[Publish QA] freeze embedding metering failed:', sourceRef, error)
      }
    }
  } catch (error) {
    console.error('[Publish QA] freeze embedding metering unavailable:', deckId, error)
  }
}

async function setStatusIfClaimCurrent(
  deckId: string,
  claim: QaCorpusBuildClaim,
  status: 'failed'
): Promise<void> {
  await prisma.publishedDeck.updateMany({
    where: {
      id: deckId,
      qaCorpusStatus: 'building',
      qaCorpusVersion: claim.corpusVersion,
      snapshotPresentationId: claim.snapshotPresentationId,
      revokedAt: null,
      qaEnabled: true,
    },
    data: {
      qaCorpusStatus: status,
      qaCorpusVersion: null,
    },
  })
}
