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
import { isCorpusUsable } from '@/lib/publish/qa-corpus'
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
    const byRef = new Map(
      stored
        .filter((row) => isSlideSourceKind(row.sourceKind))
        .map((row) => [row.sourceRef, row])
    )
    for (const source of live) {
      if (!isSlideSourceKind(source.source_kind)) continue
      const existing = byRef.get(source.source_ref)
      if (existing) {
        byRef.set(source.source_ref, { ...existing, chunkCount: source.chunk_count })
        continue
      }
      byRef.set(source.source_ref, {
        id: '',
        publishedDeckId: owned.deck.id,
        sourceRef: source.source_ref,
        sourceKind: source.source_kind,
        sourceLabel: source.source_label,
        chunkCount: source.chunk_count,
        allowedForQa: defaultAllowForKind(source.source_kind),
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

    // Also guard against enabling an existing non-slide row by spoofing sourceKind='deck'.
    const enableRefs = updates.filter((u) => u.allowedForQa).map((u) => u.sourceRef)
    if (enableRefs.length > 0) {
      const existingRows = await prisma.publishedDeckSource.findMany({
        where: { publishedDeckId: owned.deck.id, sourceRef: { in: enableRefs } },
        select: { sourceRef: true, sourceKind: true },
      })
      if (existingRows.some((row) => !isSlideSourceKind(row.sourceKind))) {
        return NextResponse.json(
          { error: 'Answers use published slides only. Uploaded files cannot be enabled in this release.' },
          { status: 400 }
        )
      }
    }

    await prisma.$transaction(
      updates.map((update) =>
        prisma.publishedDeckSource.upsert({
          where: {
            publishedDeckId_sourceRef: {
              publishedDeckId: owned.deck.id,
              sourceRef: update.sourceRef,
            },
          },
          create: { publishedDeckId: owned.deck.id, ...update },
          // The label may legitimately have changed; the DECISION is what the
          // owner just sent, so it always wins.
          update: { allowedForQa: update.allowedForQa, sourceLabel: update.sourceLabel },
        })
      )
    )

    // The corpus was frozen under the OLD allowlist. Changing slide exclusions
    // (either turning a slide off or turning a previously excluded slide back on)
    // does not alter frozen chunks until a rebuild runs.
    const needsRefreeze = updates.length > 0

    return NextResponse.json({
      updated: updates.length,
      needsRefreeze,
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
