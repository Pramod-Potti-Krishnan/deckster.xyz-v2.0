import { ServiceUrlConfigError } from '@/lib/service-url'
/**
 * GET/POST /api/publish/[slug]/qa-corpus — corpus status, and rebuild on demand.
 *
 * Publishing and enabling Q&A both build the corpus automatically, so this
 * exists for the cases they do not cover:
 *
 *   - the owner changed the source allowlist and needs the denied content
 *     actually removed (denial is enforced by not copying, which only takes
 *     effect on the next freeze);
 *   - a build failed and they want to try again without a pointless republish.
 *
 * POST is idempotent in effect — a rebuild always supersedes whatever version
 * was there — so a double-click costs embedding, not correctness.
 */

import { NextRequest, NextResponse } from 'next/server'
import { after } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireApprovedUser } from '@/lib/api-hardening'
import { requireDeckOwner } from '@/lib/publish/qa-owner'
import { refreshQaCorpus } from '@/lib/publish/qa-corpus'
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

    // No `stale` flag. The obvious computation — qaCorpusVersion !== version —
    // is wrong: `version` is a lifecycle CAS counter that bumps on EVERY
    // settings write, so toggling PDF download would report the corpus as
    // stale. Real staleness is "frozen from an older snapshot", which needs the
    // snapshot id the freeze used, and that is not recorded. A knowingly-wrong
    // signal is worse than none, so this ships without one.
    return NextResponse.json({
      status: owned.deck.qaCorpusStatus,
      version: owned.deck.qaCorpusVersion,
      configured: isQaBackendConfigured(),
    })
  } catch (error) {
    if (error instanceof ServiceUrlConfigError) return NextResponse.json({ error: error.message, code: error.code }, { status: 503 })
    console.error('[Publish QA] corpus status failed:', error)
    return NextResponse.json({ error: 'Could not read corpus status' }, { status: 500 })
  }
}

export async function POST(
  _request: NextRequest,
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

    // Report 'building' immediately so the UI reflects the click, then do the
    // work after the response — a freeze can take tens of seconds and the owner
    // should not be watching a spinner for it.
    await prisma.publishedDeck.update({
      where: { id: owned.deck.id },
      data: { qaCorpusStatus: 'building' },
    })
    after(() => refreshQaCorpus(owned.deck.id))

    return NextResponse.json({ status: 'building' })
  } catch (error) {
    if (error instanceof ServiceUrlConfigError) return NextResponse.json({ error: error.message, code: error.code }, { status: 503 })
    console.error('[Publish QA] corpus rebuild failed:', error)
    return NextResponse.json({ error: 'Could not start the rebuild' }, { status: 500 })
  }
}
