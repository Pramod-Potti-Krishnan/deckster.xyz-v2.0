import { ServiceUrlConfigError } from '@/lib/service-url'
/**
 * GET/POST /api/publish/[slug]/qa-corpus — corpus status, and rebuild on demand.
 *
 * POST claims a fresh build version synchronously BEFORE scheduling `after()`,
 * so concurrent edits and superseded builds never race. On legacy decks
 * (`ready`, `partial`, `slides_ready`), `qaAutoAnswer` omission is treated as
 * `false`; on ordinary rebuilds, the deck's explicit `qaAutoAnswer` setting is
 * preserved.
 */

import { NextRequest, NextResponse } from 'next/server'
import { after } from 'next/server'
import { requireApprovedUser } from '@/lib/api-hardening'
import { requireDeckOwner } from '@/lib/publish/qa-owner'
import { claimQaCorpusBuild, refreshQaCorpus } from '@/lib/publish/qa-corpus'
import { isQaBackendConfigured } from '@/lib/publish/qa'

export const dynamic = 'force-dynamic'

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  const notApproved = await requireApprovedUser()
  if (notApproved) return notApproved
  try {
    const { slug } = await params
    const owned = await requireDeckOwner(slug)
    if (owned.error) return owned.error

    return NextResponse.json({
      status: owned.deck.qaCorpusStatus,
      version: owned.deck.qaCorpusVersion,
      deckVersion: owned.deck.version,
      qaAutoAnswer: owned.deck.qaAutoAnswer,
      configured: isQaBackendConfigured(),
    })
  } catch (error) {
    if (error instanceof ServiceUrlConfigError) return NextResponse.json({ error: error.message, code: error.code }, { status: 503 })
    console.error('[Publish QA] corpus status failed:', error)
    return NextResponse.json({ error: 'Could not read corpus status' }, { status: 500 })
  }
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  const notApproved = await requireApprovedUser()
  if (notApproved) return notApproved
  try {
    const { slug } = await params
    const owned = await requireDeckOwner(slug)
    if (owned.error) return owned.error

    if (!isQaBackendConfigured()) {
      return NextResponse.json(
        { error: 'Q&A is not available on this deployment' },
        { status: 503 }
      )
    }
    if (owned.deck.revokedAt) {
      return NextResponse.json(
        { error: 'This deck is unpublished. Republish it first.' },
        { status: 409 }
      )
    }
    if (!owned.deck.qaEnabled) {
      return NextResponse.json(
        { error: 'Turn on questions for this deck first' },
        { status: 400 }
      )
    }

    const rawBody = await request.json().catch(() => null)
    const body = rawBody && typeof rawBody === 'object' && !Array.isArray(rawBody)
      ? (rawBody as Record<string, unknown>)
      : {}

    // Claim at request time BEFORE scheduling background work.
    // On legacy decks, omitted qaAutoAnswer defaults to false; on ordinary
    // rebuilds, the deck's explicit qaAutoAnswer setting is preserved.
    const claim = await claimQaCorpusBuild(owned.deck.id, {
      legacyAutoAnswer: body.qaAutoAnswer,
      explicitAutoAnswer:
        typeof body.qaAutoAnswer === 'boolean' ? body.qaAutoAnswer : undefined,
    })
    if (!claim) {
      return NextResponse.json(
        { error: 'Publish state changed, please retry' },
        { status: 409 }
      )
    }

    after(() => refreshQaCorpus(owned.deck.id, claim))

    return NextResponse.json({
      status: 'building',
      corpusVersion: claim.corpusVersion,
      deckVersion: claim.corpusVersion,
      qaAutoAnswer: claim.qaAutoAnswer,
    })
  } catch (error) {
    if (error instanceof ServiceUrlConfigError) return NextResponse.json({ error: error.message, code: error.code }, { status: 503 })
    console.error('[Publish QA] corpus rebuild failed:', error)
    return NextResponse.json({ error: 'Could not start the rebuild' }, { status: 500 })
  }
}
