import { ServiceUrlConfigError } from '@/lib/service-url'
/**
 * GET/PATCH /api/publish/[slug]/qa-sources — per-file & per-slide Q&A consent.
 *
 * Eligible supporting files are discovered from Researcher's server-only
 * `POST /api/v1/qa/documents` endpoint using session IDs derived strictly from
 * the owned `PublishedDeck` and `ChatSession` (checking BOTH user IDs).
 * Frozen corpus rows are NEVER used to discover private files.
 *
 * Every supporting file defaults Off and requires an explicit owner click
 * stored under `sourceKind = "document"` and `sourceRef = "file-v1:<UUID>"`.
 * Turning any file or slide Off/On atomically increments `version`, clears
 * `qaCorpusVersion`, and marks `qaCorpusStatus = "needs_rebuild"` in the same
 * transaction so Off takes effect immediately on commit and On waits for a
 * full rebuild.
 */

import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireDeckOwner, resolveOwnedDeckUploadContext } from '@/lib/publish/qa-owner'
import { listQaCorpusSources, listResearcherQaDocuments } from '@/lib/publish/qa'
import {
  DOCUMENT_REF_PREFIX,
  baseSlideSourceRef,
  canonicalDocumentRef,
  isCanonicalDocumentRef,
  isCorpusUsable,
  isLegacyCorpusStatus,
  shortDocumentId,
} from '@/lib/publish/qa-corpus'
import { getPresentationJson } from '@/lib/publish/layout'
import { stripLabelMarkup } from '@/lib/publish/qa-citations'

export const dynamic = 'force-dynamic'

function isSlideSourceKind(kind: string): boolean {
  return kind.trim().toLowerCase() === 'deck'
}

function isDocumentSourceKind(kind: string): boolean {
  return kind.trim().toLowerCase() === 'document'
}

type EffectiveState = 'off' | 'on_after_rebuild' | 'on'

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await params
    const owned = await requireDeckOwner(slug)
    if (owned.error) return owned.error

    const stored = await prisma.publishedDeckSource.findMany({
      where: { publishedDeckId: owned.deck.id },
      orderBy: [{ sourceKind: 'asc' }, { sourceLabel: 'asc' }],
    })

    // Derive candidate Researcher sessions strictly from the owned PublishedDeck
    // and ChatSession (never from the browser).
    const uploadCtx = await resolveOwnedDeckUploadContext(owned.deck, owned.userId)
    let inventoryAvailable = false
    let eligibleDocs: Awaited<ReturnType<typeof listResearcherQaDocuments>>['documents'] = []
    let unavailableDocs: Awaited<ReturnType<typeof listResearcherQaDocuments>>['unavailable'] = []

    if (uploadCtx.ok) {
      try {
        const inventory = await listResearcherQaDocuments({
          sessionIds: uploadCtx.sessionIds,
          ownerUserId: uploadCtx.ownerUserId,
          ownerEmail: uploadCtx.ownerEmail,
        })
        eligibleDocs = inventory.documents
        unavailableDocs = inventory.unavailable
        inventoryAvailable = true
      } catch (error) {
        console.error('[Publish QA] supporting file inventory read failed:', error)
        inventoryAvailable = false
      }
    }

    // Reconcile slides and current-build membership against ONLY a current
    // `consent_ready` build with a positive `qaCorpusVersion`.
    // NEVER use frozen rows to discover private files.
    const corpusUsable =
      isCorpusUsable(owned.deck.qaCorpusStatus) &&
      typeof owned.deck.qaCorpusVersion === 'number' &&
      Number.isSafeInteger(owned.deck.qaCorpusVersion) &&
      owned.deck.qaCorpusVersion > 0

    let live: Awaited<ReturnType<typeof listQaCorpusSources>> = []
    if (corpusUsable && owned.deck.qaCorpusVersion !== null) {
      try {
        live = await listQaCorpusSources(owned.deck.id, owned.deck.qaCorpusVersion)
      } catch (error) {
        console.error('[Publish QA] corpus source listing failed:', error)
      }
    }

    // Membership check ONLY for already-verified `file-v1:<uuid>` rows to show
    // "On" vs "On after rebuild" — never used to discover private files.
    const activeFrozenDocumentRefs = new Set<string>()
    for (const row of live) {
      if (isDocumentSourceKind(row.source_kind) && isCanonicalDocumentRef(row.source_ref)) {
        activeFrozenDocumentRefs.add(row.source_ref)
      }
    }

    // --- 1. Slides (keep existing slide denials across all numbered chunks) ---
    const storedSlides = stored.filter((row) => isSlideSourceKind(row.sourceKind))
    const deniedSlideBases = new Set(
      storedSlides
        .filter((row) => !row.allowedForQa)
        .map((row) => baseSlideSourceRef(row.sourceRef))
    )

    const slidesByRef = new Map<
      string,
      {
        sourceRef: string
        sourceKind: 'deck'
        sourceLabel: string | null
        chunkCount: number
        allowedForQa: boolean
      }
    >()
    for (const row of storedSlides) {
      const baseRef = baseSlideSourceRef(row.sourceRef)
      if (!baseRef) continue
      const existing = slidesByRef.get(baseRef)
      const allowedForQa = !deniedSlideBases.has(baseRef) && row.allowedForQa
      if (existing) {
        slidesByRef.set(baseRef, {
          ...existing,
          chunkCount: existing.chunkCount + row.chunkCount,
          allowedForQa: existing.allowedForQa && allowedForQa,
        })
      } else {
        slidesByRef.set(baseRef, {
          sourceRef: baseRef,
          sourceKind: 'deck',
          sourceLabel: row.sourceLabel,
          chunkCount: row.chunkCount,
          allowedForQa,
        })
      }
    }

    const liveSlideCounted = new Set<string>()
    for (const source of live) {
      if (!isSlideSourceKind(source.source_kind)) continue
      const baseRef = baseSlideSourceRef(source.source_ref)
      if (!baseRef) continue
      const existing = slidesByRef.get(baseRef)
      const firstLiveForBase = !liveSlideCounted.has(baseRef)
      liveSlideCounted.add(baseRef)
      if (existing) {
        slidesByRef.set(baseRef, {
          ...existing,
          chunkCount: firstLiveForBase
            ? source.chunk_count
            : existing.chunkCount + source.chunk_count,
          sourceLabel: existing.sourceLabel || source.source_label,
          allowedForQa: !deniedSlideBases.has(baseRef) && existing.allowedForQa,
        })
      } else {
        slidesByRef.set(baseRef, {
          sourceRef: baseRef,
          sourceKind: 'deck',
          sourceLabel: source.source_label,
          chunkCount: source.chunk_count,
          allowedForQa: !deniedSlideBases.has(baseRef),
        })
      }
    }

    // --- 2. Supporting files (canonical `file-v1:<uuid>` ONLY; ignore legacy/unknown) ---
    const savedDocByRef = new Map<string, (typeof stored)[number]>()
    for (const row of stored) {
      if (isDocumentSourceKind(row.sourceKind) && isCanonicalDocumentRef(row.sourceRef)) {
        savedDocByRef.set(row.sourceRef, row)
      }
    }

    // Resolve each verified upload to EXACTLY ONE session; reject ambiguous duplicates.
    const sessionsPerDocRef = new Map<string, Set<string>>()
    for (const doc of eligibleDocs) {
      const canonical = canonicalDocumentRef(doc.document_id)
      if (!canonical || canonical !== doc.source_ref) continue
      const sid = typeof doc.session_id === 'string' ? doc.session_id.trim() : ''
      if (!sid) continue
      let sessions = sessionsPerDocRef.get(canonical)
      if (!sessions) {
        sessions = new Set<string>()
        sessionsPerDocRef.set(canonical, sessions)
      }
      sessions.add(sid)
    }

    const seenEligibleRefs = new Set<string>()
    const documentSources: Array<{
      sourceRef: string
      sourceKind: 'document'
      sourceLabel: string
      uploadedAt: string | null
      shortId: string
      chunkCount: number
      allowedForQa: boolean
      effectiveState: EffectiveState
      available: boolean
      canTurnOn: boolean
      canTurnOff: boolean
    }> = []

    const unavailableSources: Array<{
      sourceRef: string | null
      sourceKind: 'document'
      sourceLabel: string
      uploadedAt: string | null
      shortId: string | null
      chunkCount: number
      allowedForQa: boolean
      effectiveState: EffectiveState
      available: false
      reason: string
      canTurnOn: false
      canTurnOff: boolean
    }> = []

    for (const doc of eligibleDocs) {
      const canonical = canonicalDocumentRef(doc.document_id)
      if (!canonical || canonical !== doc.source_ref) continue
      if (seenEligibleRefs.has(canonical)) continue
      const sessions = sessionsPerDocRef.get(canonical)
      if (!sessions || sessions.size !== 1) {
        unavailableSources.push({
          sourceRef: null,
          sourceKind: 'document',
          sourceLabel: stripLabelMarkup(doc.display_name || 'Untitled document'),
          uploadedAt: doc.uploaded_at ?? null,
          shortId: shortDocumentId(canonical),
          chunkCount: 0,
          allowedForQa: false,
          effectiveState: 'off',
          available: false,
          reason: 'ambiguous',
          canTurnOn: false,
          canTurnOff: false,
        })
        continue
      }
      seenEligibleRefs.add(canonical)
      const saved = savedDocByRef.get(canonical)
      const allowedForQa = saved?.allowedForQa === true
      const effectiveState: EffectiveState = !allowedForQa
        ? 'off'
        : corpusUsable && activeFrozenDocumentRefs.has(canonical)
          ? 'on'
          : 'on_after_rebuild'

      // NEVER include doc.session_id in the browser response.
      documentSources.push({
        sourceRef: canonical,
        sourceKind: 'document',
        sourceLabel: stripLabelMarkup(doc.display_name || 'Untitled document'),
        uploadedAt: doc.uploaded_at ?? null,
        shortId: shortDocumentId(canonical),
        chunkCount: doc.chunk_count,
        allowedForQa,
        effectiveState,
        available: true,
        canTurnOn: inventoryAvailable,
        canTurnOff: true,
      })
    }

    // Unsupported or unverified uploads reported by Researcher -> unavailable, never selectable.
    for (const item of unavailableDocs) {
      unavailableSources.push({
        sourceRef: null,
        sourceKind: 'document',
        sourceLabel: stripLabelMarkup(item.display_name || 'Untitled document'),
        uploadedAt: item.uploaded_at ?? null,
        shortId: null,
        chunkCount: 0,
        allowedForQa: false,
        effectiveState: 'off',
        available: false,
        reason: item.reason || 'unavailable',
        canTurnOn: false,
        canTurnOff: false,
      })
    }

    // Preserve saved canonical decisions whose upload is missing or when inventory failed:
    // never selectable for On, but turning Off remains permitted.
    for (const [ref, saved] of savedDocByRef.entries()) {
      if (seenEligibleRefs.has(ref)) continue
      const allowedForQa = saved.allowedForQa === true
      const effectiveState: EffectiveState = !allowedForQa
        ? 'off'
        : corpusUsable && activeFrozenDocumentRefs.has(ref)
          ? 'on'
          : 'on_after_rebuild'
      unavailableSources.push({
        sourceRef: ref,
        sourceKind: 'document',
        sourceLabel: stripLabelMarkup(saved.sourceLabel || `File ${shortDocumentId(ref)}`),
        uploadedAt: null,
        shortId: shortDocumentId(ref),
        chunkCount: saved.chunkCount,
        allowedForQa,
        effectiveState,
        available: false,
        reason: inventoryAvailable ? 'removed' : 'inventory_unavailable',
        canTurnOn: false,
        canTurnOff: true,
      })
    }

    const slideSources = [...slidesByRef.values()].map((row) => ({
      sourceRef: row.sourceRef,
      sourceKind: row.sourceKind,
      sourceLabel: row.sourceLabel ? stripLabelMarkup(row.sourceLabel) : null,
      uploadedAt: null as string | null,
      shortId: null as string | null,
      chunkCount: row.chunkCount,
      allowedForQa: row.allowedForQa,
      effectiveState: (
        !row.allowedForQa
          ? 'off'
          : corpusUsable
            ? 'on'
            : 'on_after_rebuild'
      ) as EffectiveState,
      available: true,
      canTurnOn: true,
      canTurnOff: true,
    }))

    return NextResponse.json({
      sources: [...documentSources, ...slideSources],
      unavailableSources,
      inventoryAvailable,
      deckVersion: owned.deck.version,
      corpusStatus: owned.deck.qaCorpusStatus,
      corpusVersion: owned.deck.qaCorpusVersion,
      qaAutoAnswer: owned.deck.qaAutoAnswer,
    })
  } catch (error) {
    if (error instanceof ServiceUrlConfigError) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: 503 })
    }
    console.error('[Publish QA] sources read failed:', error)
    return NextResponse.json({ error: 'Could not load Q&A sources' }, { status: 500 })
  }
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await params
    const owned = await requireDeckOwner(slug)
    if (owned.error) return owned.error

    const body = await request.json().catch(() => null)
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json(
        { error: 'Body must be { sourceRef, sourceKind, allowedForQa, expectedVersion }' },
        { status: 400 }
      )
    }
    // Reject bulk payloads: only the single changed row is permitted.
    if ('sources' in body) {
      return NextResponse.json(
        { error: 'Update one source at a time with { sourceRef, sourceKind, allowedForQa, expectedVersion }' },
        { status: 400 }
      )
    }

    const expectedVersion = (body as Record<string, unknown>).expectedVersion
    if (
      typeof expectedVersion !== 'number' ||
      !Number.isSafeInteger(expectedVersion) ||
      expectedVersion < 0
    ) {
      return NextResponse.json(
        { error: 'expectedVersion must be a non-negative integer' },
        { status: 400 }
      )
    }

    const allowedForQa = (body as Record<string, unknown>).allowedForQa
    if (typeof allowedForQa !== 'boolean') {
      return NextResponse.json({ error: 'allowedForQa must be a boolean' }, { status: 400 })
    }

    const rawKind = (body as Record<string, unknown>).sourceKind
    if (typeof rawKind !== 'string' || (rawKind !== 'deck' && rawKind !== 'document')) {
      return NextResponse.json(
        { error: "sourceKind must be 'deck' or 'document'" },
        { status: 400 }
      )
    }
    const sourceKind: 'deck' | 'document' = rawKind

    const rawRef = (body as Record<string, unknown>).sourceRef
    if (
      typeof rawRef !== 'string' ||
      !rawRef.trim() ||
      rawRef !== rawRef.trim() ||
      rawRef.length > 300
    ) {
      return NextResponse.json({ error: 'Invalid sourceRef' }, { status: 400 })
    }
    const sourceRef = rawRef

    if (owned.deck.revokedAt) {
      return NextResponse.json(
        { error: 'This deck is unpublished. Republish it first.' },
        { status: 409 }
      )
    }

    let resolvedLabel: string | null =
      typeof (body as Record<string, unknown>).sourceLabel === 'string'
        ? ((body as Record<string, unknown>).sourceLabel as string).slice(0, 300)
        : null
    let resolvedChunkCount: number | undefined

    if (sourceKind === 'document') {
      if (!isCanonicalDocumentRef(sourceRef)) {
        return NextResponse.json(
          { error: 'Supporting files must use a canonical file-v1 document ID.' },
          { status: 400 }
        )
      }

      if (allowedForQa) {
        // Turning a supporting file ON requires live verification against
        // Researcher's server-derived eligible list (resolving to exactly 1 session).
        const uploadCtx = await resolveOwnedDeckUploadContext(owned.deck, owned.userId)
        if (!uploadCtx.ok) {
          return NextResponse.json(
            { error: 'Could not verify ownership of supporting files for this deck.' },
            { status: 403 }
          )
        }

        let inventory
        try {
          inventory = await listResearcherQaDocuments({
            sessionIds: uploadCtx.sessionIds,
            ownerUserId: uploadCtx.ownerUserId,
            ownerEmail: uploadCtx.ownerEmail,
          })
        } catch (error) {
          console.error('[Publish QA] inventory check failed during document enable:', error)
          return NextResponse.json(
            {
              error:
                'Could not verify supporting files right now. You can still turn files off, but turning new files on is paused until the list loads.',
            },
            { status: 503 }
          )
        }

        const matchingDocs = inventory.documents.filter(
          (doc) =>
            canonicalDocumentRef(doc.document_id) === sourceRef &&
            doc.source_ref === sourceRef &&
            typeof doc.session_id === 'string' &&
            doc.session_id.trim().length > 0
        )
        const distinctSessions = new Set(matchingDocs.map((d) => d.session_id.trim()))
        if (matchingDocs.length === 0 || distinctSessions.size !== 1) {
          return NextResponse.json(
            { error: 'This supporting file is unavailable or cannot be enabled.' },
            { status: 400 }
          )
        }
        resolvedLabel = stripLabelMarkup(matchingDocs[0].display_name || 'Untitled document').slice(
          0,
          300
        )
        resolvedChunkCount = matchingDocs[0].chunk_count
      } else {
        // Turning OFF: always permit turning off an existing decision even if
        // the upload is gone or inventory fails.
        const existingDecision = await prisma.publishedDeckSource.findFirst({
          where: {
            publishedDeckId: owned.deck.id,
            sourceRef,
            sourceKind: 'document',
          },
          select: { sourceRef: true, sourceLabel: true, chunkCount: true },
        })
        if (existingDecision) {
          resolvedLabel = existingDecision.sourceLabel
          resolvedChunkCount = existingDecision.chunkCount
        } else {
          const uploadCtx = await resolveOwnedDeckUploadContext(owned.deck, owned.userId)
          if (!uploadCtx.ok) {
            return NextResponse.json(
              { error: 'This supporting file was not found on this deck.' },
              { status: 400 }
            )
          }
          let matched = null
          try {
            const inventory = await listResearcherQaDocuments({
              sessionIds: uploadCtx.sessionIds,
              ownerUserId: uploadCtx.ownerUserId,
              ownerEmail: uploadCtx.ownerEmail,
            })
            matched =
              inventory.documents.find(
                (doc) =>
                  canonicalDocumentRef(doc.document_id) === sourceRef &&
                  doc.source_ref === sourceRef
              ) ?? null
          } catch {
            return NextResponse.json(
              { error: 'Could not verify supporting files right now.' },
              { status: 503 }
            )
          }
          if (!matched) {
            return NextResponse.json(
              { error: 'This supporting file was not found on this deck.' },
              { status: 400 }
            )
          }
          resolvedLabel = stripLabelMarkup(matched.display_name || 'Untitled document').slice(0, 300)
          resolvedChunkCount = matched.chunk_count
        }
      }
    } else {
      // Slide source validation: reject document/prefixed spoofs.
      if (sourceRef.startsWith(DOCUMENT_REF_PREFIX) || isCanonicalDocumentRef(sourceRef)) {
        return NextResponse.json({ error: 'Invalid slide source reference' }, { status: 400 })
      }
      const baseRef = baseSlideSourceRef(sourceRef)
      if (!baseRef) {
        return NextResponse.json({ error: 'Invalid slide source reference' }, { status: 400 })
      }

      if (allowedForQa) {
        const knownSlideRefs = new Set<string>()
        const storedSlides = await prisma.publishedDeckSource.findMany({
          where: { publishedDeckId: owned.deck.id, sourceKind: 'deck' },
          select: { sourceRef: true },
        })
        for (const row of storedSlides) {
          knownSlideRefs.add(baseSlideSourceRef(row.sourceRef))
        }
        if (
          !knownSlideRefs.has(baseRef) &&
          isCorpusUsable(owned.deck.qaCorpusStatus) &&
          typeof owned.deck.qaCorpusVersion === 'number' &&
          owned.deck.qaCorpusVersion > 0
        ) {
          try {
            const live = await listQaCorpusSources(owned.deck.id, owned.deck.qaCorpusVersion)
            for (const row of live) {
              if (isSlideSourceKind(row.source_kind)) {
                knownSlideRefs.add(baseSlideSourceRef(row.source_ref))
              }
            }
          } catch {
            // Fall through to snapshot check.
          }
        }
        if (!knownSlideRefs.has(baseRef) && owned.deck.snapshotPresentationId) {
          const snapshot = await getPresentationJson(owned.deck.snapshotPresentationId, 2000)
          const slides = Array.isArray(snapshot?.slides) ? snapshot.slides : []
          slides.forEach((slide: unknown, idx: number) => {
            if (slide && typeof slide === 'object') {
              const s = slide as Record<string, unknown>
              const ref =
                typeof s.slide_id === 'string' && s.slide_id.trim()
                  ? s.slide_id.trim()
                  : `slide_${idx + 1}`
              knownSlideRefs.add(baseSlideSourceRef(ref))
            }
          })
        }
        if (!knownSlideRefs.has(baseRef)) {
          return NextResponse.json(
            { error: 'Slide not found on this published deck.' },
            { status: 400 }
          )
        }
      }
    }

    // In ONE transaction: verify owner, active link, and expected deck version,
    // increment version, clear qaCorpusVersion, set qaCorpusStatus=needs_rebuild,
    // and upsert the decision (syncing all numbered slide chunks for slides).
    const txOutcome = await prisma.$transaction(async (tx) => {
      const currentDeck = await tx.publishedDeck.findUnique({
        where: { id: owned.deck.id },
        select: {
          id: true,
          userId: true,
          revokedAt: true,
          version: true,
          qaCorpusStatus: true,
          qaAutoAnswer: true,
        },
      })
      if (!currentDeck || currentDeck.userId !== owned.userId) {
        return { outcome: 'not_found' as const }
      }
      if (currentDeck.revokedAt) {
        return { outcome: 'revoked' as const }
      }
      if (currentDeck.version !== expectedVersion) {
        return { outcome: 'conflict' as const }
      }

      const wasLegacy = isLegacyCorpusStatus(currentDeck.qaCorpusStatus)
      const nextAutoAnswer = wasLegacy ? false : currentDeck.qaAutoAnswer === true

      const existingRows = await tx.publishedDeckSource.findMany({
        where: { publishedDeckId: owned.deck.id },
        select: { sourceRef: true, sourceKind: true },
      })

      if (sourceKind === 'deck') {
        const baseRef = baseSlideSourceRef(sourceRef)
        const collidesWithNonSlide = existingRows.some(
          (row) =>
            !isSlideSourceKind(row.sourceKind) &&
            (row.sourceRef === sourceRef ||
              row.sourceRef === baseRef ||
              baseSlideSourceRef(row.sourceRef) === baseRef)
        )
        if (collidesWithNonSlide) {
          return { outcome: 'bad_kind' as const }
        }
      }

      const cas = await tx.publishedDeck.updateMany({
        where: {
          id: owned.deck.id,
          userId: owned.userId,
          revokedAt: null,
          version: expectedVersion,
        },
        data: {
          version: { increment: 1 },
          qaCorpusStatus: 'needs_rebuild',
          qaCorpusVersion: null,
          ...(wasLegacy ? { qaAutoAnswer: false } : {}),
        },
      })
      if (cas.count === 0) {
        return { outcome: 'conflict' as const }
      }

      const targetRefs = new Set<string>([sourceRef])
      if (sourceKind === 'deck') {
        const baseRef = baseSlideSourceRef(sourceRef)
        if (baseRef) {
          targetRefs.add(baseRef)
          for (const row of existingRows) {
            if (
              isSlideSourceKind(row.sourceKind) &&
              baseSlideSourceRef(row.sourceRef) === baseRef
            ) {
              targetRefs.add(row.sourceRef)
            }
          }
        }
      }

      for (const ref of targetRefs) {
        await tx.publishedDeckSource.upsert({
          where: {
            publishedDeckId_sourceRef: {
              publishedDeckId: owned.deck.id,
              sourceRef: ref,
            },
          },
          create: {
            publishedDeckId: owned.deck.id,
            sourceRef: ref,
            sourceKind,
            sourceLabel: resolvedLabel,
            ...(resolvedChunkCount !== undefined ? { chunkCount: resolvedChunkCount } : {}),
            allowedForQa,
          },
          update: {
            sourceKind,
            allowedForQa,
            ...(resolvedLabel !== null ? { sourceLabel: resolvedLabel } : {}),
            ...(resolvedChunkCount !== undefined ? { chunkCount: resolvedChunkCount } : {}),
          },
        })
      }

      return { outcome: 'ok' as const, nextVersion: expectedVersion + 1, qaAutoAnswer: nextAutoAnswer }
    })

    if (txOutcome.outcome === 'not_found') {
      return NextResponse.json({ error: 'Published deck not found' }, { status: 404 })
    }
    if (txOutcome.outcome === 'revoked') {
      return NextResponse.json(
        { error: 'This deck is unpublished. Republish it first.' },
        { status: 409 }
      )
    }
    if (txOutcome.outcome === 'bad_kind') {
      return NextResponse.json(
        { error: 'Source kind does not match this item.' },
        { status: 400 }
      )
    }
    if (txOutcome.outcome === 'conflict') {
      return NextResponse.json(
        { error: 'These settings changed elsewhere. Reloading the latest state.', code: 'STALE_VERSION' },
        { status: 409 }
      )
    }

    return NextResponse.json({
      updated: 1,
      sourceRef,
      sourceKind,
      allowedForQa,
      deckVersion: txOutcome.nextVersion,
      corpusStatus: 'needs_rebuild',
      corpusVersion: null,
      qaAutoAnswer: txOutcome.qaAutoAnswer,
      needsRefreeze: true,
      message: 'Questions go to you until you rebuild',
    })
  } catch (error) {
    if (error instanceof ServiceUrlConfigError) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: 503 })
    }
    console.error('[Publish QA] sources update failed:', error)
    return NextResponse.json({ error: 'Could not update Q&A sources' }, { status: 500 })
  }
}
