import { ServiceUrlConfigError } from '@/lib/service-url'
/**
 * GET/PATCH /api/publish/[slug]/qa-sources — the per-document Q&A allowlist.
 *
 * This table lives in the PUBLISH schema, not knowledge/KG, and that is a
 * deliberate boundary: the two are maintained by different teams and a shared
 * table is a standing invitation for one team's change to silently alter the
 * other's behaviour. Publish decides what publish exposes.
 *
 * The decision travels OUT to Researcher on freeze and is enforced by NOT
 * COPYING the denied source into the frozen corpus. Researcher never reads this
 * table. That is why denial is durable rather than a filter someone can forget:
 * the bytes are not there.
 *
 * Defaults are per KIND, and asymmetric on purpose. Deck slides and public web
 * pages default to allowed — the audience can already see one and anyone can
 * see the other. Uploads and internal research default to DENIED. A denied
 * source costs a missed answer, which the owner's inbox recovers; an allowed
 * confidential one costs a leak, which nothing recovers.
 */

import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireDeckOwner } from '@/lib/publish/qa-owner'
import { listQaCorpusSources } from '@/lib/publish/qa'
import {
  baseSlideSourceRef,
  expandDeniedSlideRefs,
  isCorpusUsable,
} from '@/lib/publish/qa-corpus'
import { stripLabelMarkup } from '@/lib/publish/qa-citations'
import { defaultAllowForKind } from '@/lib/publish/qa-source-policy'

export const dynamic = 'force-dynamic'

function isSlideSourceKind(kind: string): boolean {
  return kind.trim().toLowerCase() === 'deck'
}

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

    // Reconcile against what is actually IN the frozen slide-only corpus.
    // Only 'slides_ready' corpora are accepted; legacy 'ready'/'partial' corpora
    // are treated as unbuilt until refreshed.
    let live: Awaited<ReturnType<typeof listQaCorpusSources>> = []
    if (isCorpusUsable(owned.deck.qaCorpusStatus)) {
      try {
        live = await listQaCorpusSources(owned.deck.id)
      } catch (error) {
        console.error('[Publish QA] corpus source listing failed:', error)
      }
    }

    // Answers use published slides only in this release: omit uploaded document
    // and non-slide rows so the panel never renders a switch that does nothing.
    // Collapse numbered split chunks (`slide_2#1`, `slide_2#2`) onto their base
    // slide ref and treat all numbered chunks of a denied slide as denied.
    const storedSlides = stored.filter((row) => isSlideSourceKind(row.sourceKind))
    const deniedBases = new Set(
      storedSlides
        .filter((row) => !row.allowedForQa)
        .map((row) => baseSlideSourceRef(row.sourceRef))
    )
    const byRef = new Map<string, (typeof stored)[number]>()
    for (const row of storedSlides) {
      const baseRef = baseSlideSourceRef(row.sourceRef)
      const existing = byRef.get(baseRef)
      const allowedForQa = !deniedBases.has(baseRef) && row.allowedForQa
      if (existing) {
        byRef.set(baseRef, {
          ...existing,
          chunkCount: existing.chunkCount + row.chunkCount,
          allowedForQa: existing.allowedForQa && allowedForQa,
        })
      } else {
        byRef.set(baseRef, { ...row, sourceRef: baseRef, allowedForQa })
      }
    }
    const liveCounted = new Set<string>()
    for (const source of live) {
      if (!isSlideSourceKind(source.source_kind)) continue
      const baseRef = baseSlideSourceRef(source.source_ref)
      const existing = byRef.get(baseRef)
      const firstLiveForBase = !liveCounted.has(baseRef)
      liveCounted.add(baseRef)
      if (existing) {
        byRef.set(baseRef, {
          ...existing,
          chunkCount: firstLiveForBase
            ? source.chunk_count
            : existing.chunkCount + source.chunk_count,
          sourceLabel: existing.sourceLabel || source.source_label,
          allowedForQa: !deniedBases.has(baseRef) && existing.allowedForQa,
        })
        continue
      }
      byRef.set(baseRef, {
        id: '',
        publishedDeckId: owned.deck.id,
        sourceRef: baseRef,
        sourceKind: source.source_kind,
        sourceLabel: source.source_label,
        chunkCount: source.chunk_count,
        allowedForQa: !deniedBases.has(baseRef) && defaultAllowForKind(source.source_kind),
        updatedAt: new Date(),
      })
    }

    return NextResponse.json({
      sources: [...byRef.values()].map((row) => ({
        sourceRef: row.sourceRef,
        sourceKind: row.sourceKind,
        // Owner-facing only, never serialised to /p/{slug} — but slide titles
        // are HTML, so the publish dialog was rendering raw <span style=…>
        // at the owner too. Same strip as the viewer boundary.
        sourceLabel: row.sourceLabel ? stripLabelMarkup(row.sourceLabel) : null,
        chunkCount: row.chunkCount,
        allowedForQa: row.allowedForQa,
      })),
      corpusStatus: owned.deck.qaCorpusStatus,
      corpusVersion: owned.deck.qaCorpusVersion,
    })
  } catch (error) {
    if (error instanceof ServiceUrlConfigError) return NextResponse.json({ error: error.message, code: error.code }, { status: 503 })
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
    if (!body || !Array.isArray(body.sources)) {
      return NextResponse.json(
        { error: 'Body must be { sources: [{ sourceRef, sourceKind, allowedForQa }] }' },
        { status: 400 }
      )
    }
    if (body.sources.length > 500) {
      return NextResponse.json({ error: 'Too many sources in one update' }, { status: 400 })
    }

    const updates: {
      sourceRef: string
      sourceKind: string
      sourceLabel: string | null
      allowedForQa: boolean
    }[] = []
    for (const raw of body.sources) {
      if (!raw || typeof raw.sourceRef !== 'string' || !raw.sourceRef.trim()) continue
      if (typeof raw.allowedForQa !== 'boolean') continue
      const sourceKind =
        typeof raw.sourceKind === 'string' && raw.sourceKind.trim()
          ? raw.sourceKind.trim().slice(0, 40)
          : 'document'
      if (raw.allowedForQa && !isSlideSourceKind(sourceKind)) {
        return NextResponse.json(
          { error: 'Answers use published slides only. Uploaded files cannot be enabled in this release.' },
          { status: 400 }
        )
      }
      updates.push({
        sourceRef: raw.sourceRef.trim().slice(0, 300),
        sourceKind,
        sourceLabel: typeof raw.sourceLabel === 'string' ? raw.sourceLabel.slice(0, 300) : null,
        allowedForQa: raw.allowedForQa,
      })
    }
    if (updates.length === 0) {
      return NextResponse.json({ error: 'No valid source updates' }, { status: 400 })
    }

    // Guard against enabling an existing non-slide row (including `#N`-suffixed
    // spoofs like `doc_secret#1`), sync any numbered chunk rows of toggled
    // slides so re-enabling never stays stuck on a denied `#N` row, and mark
    // the deck corpus unready in the SAME transaction.
    const enableRefSet = new Set(
      expandDeniedSlideRefs(updates.filter((u) => u.allowedForQa).map((u) => u.sourceRef))
    )
    const txOutcome = await prisma.$transaction(async (tx) => {
      const existingRows = await tx.publishedDeckSource.findMany({
        where: { publishedDeckId: owned.deck.id },
        select: { sourceRef: true, sourceKind: true },
      })

      if (enableRefSet.size > 0) {
        const blockedEnable = existingRows.some(
          (row) =>
            !isSlideSourceKind(row.sourceKind) &&
            (enableRefSet.has(row.sourceRef) ||
              enableRefSet.has(baseSlideSourceRef(row.sourceRef)))
        )
        if (blockedEnable) {
          return { rejected: true as const }
        }
      }

      for (const update of updates) {
        const targetRefs = new Set<string>([update.sourceRef])
        if (isSlideSourceKind(update.sourceKind)) {
          const baseRef = baseSlideSourceRef(update.sourceRef)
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
        for (const sourceRef of targetRefs) {
          await tx.publishedDeckSource.upsert({
            where: {
              publishedDeckId_sourceRef: {
                publishedDeckId: owned.deck.id,
                sourceRef,
              },
            },
            create: { publishedDeckId: owned.deck.id, ...update, sourceRef },
            // The label may legitimately have changed; the DECISION is what the
            // owner just sent, so it always wins.
            update: { allowedForQa: update.allowedForQa, sourceLabel: update.sourceLabel },
          })
        }
      }

      await tx.publishedDeck.update({
        where: { id: owned.deck.id },
        data: {
          qaCorpusStatus: 'none',
          qaCorpusVersion: null,
        },
      })

      return { rejected: false as const }
    })

    if (txOutcome.rejected) {
      return NextResponse.json(
        { error: 'Answers use published slides only. Uploaded files cannot be enabled in this release.' },
        { status: 400 }
      )
    }

    // The corpus was frozen under the OLD allowlist and was just marked unready
    // in the transaction above; a rebuild is required to apply the slide change.
    const needsRefreeze = updates.length > 0

    return NextResponse.json({
      updated: updates.length,
      needsRefreeze,
      corpusStatus: 'none',
      message: needsRefreeze
        ? 'Rebuild the Q&A corpus or republish the deck to apply your slide source changes.'
        : null,
    })
  } catch (error) {
    if (error instanceof ServiceUrlConfigError) return NextResponse.json({ error: error.message, code: error.code }, { status: 503 })
    console.error('[Publish QA] sources update failed:', error)
    return NextResponse.json({ error: 'Could not update Q&A sources' }, { status: 500 })
  }
}
