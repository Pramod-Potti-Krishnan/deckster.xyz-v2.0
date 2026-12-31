import { ServiceUrlConfigError } from '@/lib/service-url'
/**
 * POST /api/publish/[slug]/ask — the public Q&A endpoint.
 *
 * This is the only unauthenticated route in the product that spends money on
 * behalf of a signed-in user. Two properties have to hold no matter what the
 * caller sends:
 *
 *   1. No LLM call happens until every cheap gate has passed. Steps 1–13 below
 *      cost nothing; only step 14 does. That ordering IS the cost model.
 *   2. The response is built from `citationsForViewer`, never from Researcher's
 *      raw citation set — the raw set names the publisher's private documents.
 *
 * Gate order follows QA_RUNG1_SPEC §6.4.
 */

import { NextRequest, NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { getServerSession } from 'next-auth'
import { Prisma } from '@prisma/client'
import { authOptions } from '@/lib/auth-options'
import { prisma } from '@/lib/prisma'
import { unlockCookieName, verifyUnlockCookie } from '@/lib/publish/passcode'
import { getPresentationJson } from '@/lib/publish/layout'
import { citationsForViewer } from '@/lib/publish/qa-citations'
import { askResearcher, isQaBackendConfigured } from '@/lib/publish/qa'
import {
  expandDeniedSlideRefs,
  isCorpusUsable,
  isSnapshotStripped,
} from '@/lib/publish/qa-corpus'
import {
  clientIpFrom,
  evaluateLimits,
  hashAskerIp,
  hashFollowUpToken,
  matchFaq,
  newFollowUpToken,
  startOfUtcDay,
  startOfUtcMonth,
  validateQuestion,
  IP_BURST_WINDOW_MS,
  type LimitVerdict,
} from '@/lib/publish/qa-limits'
import { getQuotaStatus, fitsWithinCaps, type Tier } from '@/lib/quota/quota'
import { tokensToUsdCents } from '@/lib/pricing/tokens'
import { debitWallet, recordPlanUsage, InsufficientFundsError } from '@/lib/wallet'

export const dynamic = 'force-dynamic'

/** Pre-flight estimate. Only used to decide whether we can afford to try; the
 *  actual charge is always the metered usage Researcher reports back. */
const EST_TOKENS = 3000

/**
 * Defers are a 200, not an error: the asker did nothing wrong, the question is
 * recorded, and the owner can still answer it. Only genuine caller faults
 * (missing deck, bad body, rate limit) get a non-200.
 *
 * Every defer carries the follow-up handle. A defer is only worth anything if
 * the eventual answer can reach the person who asked — and for an anonymous
 * asker this token is the ONLY route back. Withholding it on the paths that
 * defer WITHOUT calling a model (corpus not ready, deck capped, Researcher
 * unreachable) would store their question somewhere they can never read the
 * reply from.
 */
function deferResponse(
  slug: string,
  recorded: { id: string; token: string },
  message: string,
  reason: string
) {
  return NextResponse.json({
    status: 'deferred',
    deferReason: reason,
    message,
    citations: [],
    provenanceLine: null,
    followUp: {
      questionId: recorded.id,
      token: recorded.token,
      url: `/p/${slug}/q/${recorded.token}`,
    },
  })
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await params

    // 1 — global kill switch. One env var turns Q&A off everywhere without a
    //     deploy touching per-deck settings.
    if (!isQaBackendConfigured()) {
      return NextResponse.json(
        { error: 'Q&A is not available on this deployment' },
        { status: 503 }
      )
    }

    // 2 — the deck must exist and still be published.
    const deck = await prisma.publishedDeck.findUnique({
      where: { slug },
      select: {
        id: true,
        userId: true,
        title: true,
        snapshotPresentationId: true,
        version: true,
        visibility: true,
        passcodeHash: true,
        revokedAt: true,
        qaEnabled: true,
        qaAutoAnswer: true,
        qaCorpusStatus: true,
        qaCorpusVersion: true,
        qaDailyCap: true,
        qaMonthlyCap: true,
        qaVisitorBurstLimit: true,
        qaVisitorDailyLimit: true,
        qaTonePreset: true,
        qaToneInstruction: true,
        qaCiteWebSources: true,
        user: { select: { name: true, tier: true } },
      },
    })
    if (!deck || deck.revokedAt) {
      return NextResponse.json({ error: 'Published deck not found' }, { status: 404 })
    }

    // 3 — restricted decks: the same unlock cookie the page itself requires.
    //     Without this, Q&A would be a side channel that answers questions
    //     about a deck the caller was never allowed to open.
    if (deck.visibility === 'restricted') {
      const cookieStore = await cookies()
      const unlockCookie = cookieStore.get(unlockCookieName(slug))?.value
      if (!verifyUnlockCookie(slug, deck.passcodeHash ?? '', unlockCookie)) {
        return NextResponse.json(
          { error: 'This deck is passcode-protected. Unlock it first.' },
          { status: 401 }
        )
      }
    }

    // 4 — per-deck opt-in. Default false: publishing must never silently
    //     attach a public LLM endpoint to someone's client deck.
    if (!deck.qaEnabled) {
      return NextResponse.json(
        { error: 'Q&A is not enabled for this deck' },
        { status: 403 }
      )
    }

    // 5 — body whitelist. Only these three fields are ever read.
    let body: Record<string, unknown>
    try {
      body = await request.json()
    } catch {
      return NextResponse.json({ error: 'Invalid request body' }, { status: 400 })
    }
    const question = validateQuestion(body.question)
    if (!question) {
      return NextResponse.json(
        { error: 'A question must be between 3 and 500 characters' },
        { status: 400 }
      )
    }
    const askerEmail =
      typeof body.email === 'string' && body.email.trim() ? body.email.trim().slice(0, 254) : null
    const askerName =
      typeof body.name === 'string' && body.name.trim() ? body.name.trim().slice(0, 80) : null

    const ownerName = deck.user?.name?.trim() || 'the deck owner'
    const ipHash = hashAskerIp(clientIpFrom(request.headers))

    // Is this the deck's own owner, signed in and testing their own feature?
    //
    // Verified server-side against deck.userId — a caller cannot claim it. The
    // per-IP limits exist to bound an ANONYMOUS client hammering a public
    // endpoint, and the owner is not that: they are authenticated and they are
    // paying for every answer. Without this, five questions locked the
    // publisher out of their own deck for ten minutes, which made the feature
    // untestable by the only person who can meaningfully test it.
    //
    // Never throws the request: an auth hiccup degrades to "treat as anonymous",
    // which is the strict direction.
    let isOwner = false
    try {
      const session = await getServerSession(authOptions)
      if (session?.user?.id) isOwner = session.user.id === deck.userId
    } catch (error) {
      console.error('[Publish QA] owner check failed, treating as anonymous:', error)
    }

    // 6/7/8 — block list, per-IP burst, per-deck caps, and atomic slot
    //     reservation in a serializable transaction. Retries a serialization
    //     conflict once, then returns 429. The transaction closes before any
    //     external/model call, and the reserved row is updated for every outcome.
    //
    //     The per-IP counts are deliberately NOT scoped to this deck: an
    //     abusive caller must not get a fresh budget per deck simply by walking
    //     a list of slugs.
    let reservation:
      | { allowed: true; recorded: { id: string; token: string } }
      | { allowed: false; verdict: Extract<LimitVerdict, { allowed: false }> }
      | null = null

    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        reservation = await prisma.$transaction(
          async (tx) => {
            const txNow = new Date()
            const blocked = await tx.deckQuestion.count({
              where: { publishedDeckId: deck.id, askerIpHash: ipHash, status: 'blocked' },
            })
            const ipInWindow = await tx.deckQuestion.count({
              where: {
                askerIpHash: ipHash,
                createdAt: { gte: new Date(txNow.getTime() - IP_BURST_WINDOW_MS) },
              },
            })
            const ipToday = await tx.deckQuestion.count({
              where: { askerIpHash: ipHash, createdAt: { gte: startOfUtcDay(txNow) } },
            })
            const deckToday = await tx.deckQuestion.count({
              where: { publishedDeckId: deck.id, createdAt: { gte: startOfUtcDay(txNow) } },
            })
            const deckThisMonth = await tx.deckQuestion.count({
              where: { publishedDeckId: deck.id, createdAt: { gte: startOfUtcMonth(txNow) } },
            })

            const verdict = evaluateLimits({
              blocked,
              ipInWindow,
              ipToday,
              deckToday,
              deckThisMonth,
              deckDailyCap: deck.qaDailyCap,
              deckMonthlyCap: deck.qaMonthlyCap,
              visitorBurstLimit: deck.qaVisitorBurstLimit,
              visitorDailyLimit: deck.qaVisitorDailyLimit,
              isOwner,
            })
            if (!verdict.allowed) {
              return { allowed: false as const, verdict }
            }

            const token = newFollowUpToken()
            const row = await tx.deckQuestion.create({
              data: {
                publishedDeckId: deck.id,
                deckVersion: deck.version,
                askerTokenHash: hashFollowUpToken(token),
                askerIpHash: ipHash,
                askerEmail,
                askerName,
                question,
                status: 'deferred',
                gateReason: 'not_ready',
              },
              select: { id: true },
            })
            return { allowed: true as const, recorded: { id: row.id, token } }
          },
          { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
        )
        break
      } catch (error) {
        if (isSerializationConflict(error)) {
          if (attempt === 0) continue
          return NextResponse.json(
            { error: 'Too many questions from this connection. Try again shortly.' },
            { status: 429, headers: { 'Retry-After': '1' } }
          )
        }
        throw error
      }
    }

    if (!reservation || !reservation.allowed) {
      const verdict = reservation?.allowed === false ? reservation.verdict : null
      // 'blocked' is silent — an abusive caller learns nothing about why, and
      // gets the same shape as an ordinary rate limit.
      return NextResponse.json(
        {
          error:
            verdict?.reason === 'capped'
              ? 'This deck has reached its question limit for now.'
              : 'Too many questions from this connection. Try again shortly.',
        },
        {
          status: 429,
          headers: verdict?.retryAfterSeconds
            ? { 'Retry-After': String(verdict.retryAfterSeconds) }
            : undefined,
        }
      )
    }

    const recorded = reservation.recorded

    // 10 — automatic-answer consent. Never treat a missing choice as consent.
    //     When Off, defer immediately to the owner without serving FAQs, cached
    //     AI answers, or calling Researcher.
    if (deck.qaAutoAnswer !== true) {
      await updateQuestion(recorded.id, {
        status: 'deferred',
        gateReason: 'disabled',
      })
      return deferResponse(
        slug,
        recorded,
        `Automatic answers are off for this deck. I've passed your question to ${ownerName}.`,
        'disabled'
      )
    }

    // 11 — corpus readiness & version match. Only a slide-only corpus frozen at
    //     the current deck version ('slides_ready') may answer automatically;
    //     legacy ('ready'/'partial'), unbuilt, or stale-version corpora defer
    //     immediately to the owner.
    if (
      !isCorpusUsable(deck.qaCorpusStatus) ||
      deck.qaCorpusVersion == null ||
      deck.qaCorpusVersion !== deck.version
    ) {
      await updateQuestion(recorded.id, {
        status: 'deferred',
        gateReason: 'not_ready',
      })
      return deferResponse(
        slug,
        recorded,
        `That isn't ready to answer automatically yet. I've passed it to ${ownerName}.`,
        'not_ready'
      )
    }

    // 11b — confirm the published snapshot is stripped of private notes and
    //     script before answering automatically. If unreadable or unstripped,
    //     defer to the owner immediately.
    const snapshot = deck.snapshotPresentationId
      ? await getPresentationJson(deck.snapshotPresentationId)
      : null
    if (!isSnapshotStripped(snapshot)) {
      await updateQuestion(recorded.id, {
        status: 'deferred',
        gateReason: 'not_ready',
      })
      return deferResponse(
        slug,
        recorded,
        `That isn't ready to answer automatically yet. I've passed it to ${ownerName}.`,
        'not_ready'
      )
    }

    // 12 — owner-written FAQ short-circuit (only when On and current corpus is
    //     usable). Old AI cache entries are skipped altogether.
    const faqs = await prisma.deckFaqItem.findMany({
      where: { publishedDeckId: deck.id, published: true },
      select: { id: true, question: true, answer: true, citations: true, approvedByName: true },
    })
    const faqHit = matchFaq(question, faqs)
    if (faqHit) {
      await updateQuestion(recorded.id, {
        status: 'answered',
        gateReason: 'faq',
        aiAnswer: faqHit.answer,
        aiCitations: (faqHit.citations ?? undefined) as never,
      })
      const { citations, provenanceLine } = citationsForViewer(
        faqHit.citations as never,
        { slug, citeWebSources: deck.qaCiteWebSources, ownerName }
      )
      return NextResponse.json({
        status: 'answered',
        source: 'faq',
        answer: faqHit.answer,
        approvedBy: faqHit.approvedByName,
        citations,
        provenanceLine,
      })
    }

    // 9 — spend pre-flight. Deliberately AFTER the free FAQ short-circuit: a
    //     capped deck should still serve owner-approved FAQ answers, since they
    //     cost nothing. It must run BEFORE the model call, so we never bill for
    //     an answer we then refuse to give.
    const ownerTier = (deck.user?.tier || 'free') as Tier
    const quota = await getQuotaStatus(deck.userId, ownerTier)
    const estCents = tokensToUsdCents(EST_TOKENS)
    const affordable =
      fitsWithinCaps(quota.caps, quota.spent, estCents) ||
      quota.walletBalanceCents >= estCents
    if (!affordable) {
      await updateQuestion(recorded.id, {
        status: 'deferred',
        gateReason: 'capped',
      })
      return deferResponse(
        slug,
        recorded,
        `I can't answer that automatically right now. I've passed it to ${ownerName}.`,
        'capped'
      )
    }

    // 13/14 — the policy classifier and the gate chain both live in
    //     Researcher, so this single call covers them.
    const deniedRefs = await deniedSourceRefs(deck.id)
    let result
    try {
      result = await askResearcher({
        qaCorpusId: deck.id,
        corpusVersion: deck.qaCorpusVersion,
        question,
        deckTitle: deck.title,
        ownerName,
        tonePreset: deck.qaTonePreset,
        toneInstruction: deck.qaToneInstruction,
        excludedSourceRefs: deniedRefs,
      })
    } catch (error) {
      console.error('[Publish QA] Researcher call failed:', error)
      await updateQuestion(recorded.id, {
        status: 'deferred',
        gateReason: 'not_ready',
      })
      return deferResponse(
        slug,
        recorded,
        `I couldn't work that out just now. I've passed it to ${ownerName}.`,
        'not_ready'
      )
    }

    // 15 — recheck version and consent BEFORE persisting/returning an AI answer.
    //     If the owner revoked the deck, switched Q&A or automatic answers off,
    //     or republished/invalidated the corpus while Researcher was running,
    //     withhold the AI answer and defer (or 404 if revoked).
    const currentDeck = await prisma.publishedDeck.findUnique({
      where: { id: deck.id },
      select: {
        snapshotPresentationId: true,
        version: true,
        revokedAt: true,
        qaEnabled: true,
        qaAutoAnswer: true,
        qaCorpusStatus: true,
        qaCorpusVersion: true,
        qaCiteWebSources: true,
      },
    })

    if (!currentDeck || currentDeck.revokedAt) {
      await updateQuestion(recorded.id, {
        status: 'deferred',
        gateReason: 'disabled',
        aiAnswer: null,
        confidence: result.confidence,
        retrievalTop: result.retrieval_top,
        modelUsed: result.model_used,
        tokensIn: result.tokens_in,
        tokensOut: result.tokens_out,
      })
      await meterQuestion({
        ownerId: deck.userId,
        questionId: recorded.id,
        slug,
        quota,
        tokens: (result.tokens_in || 0) + (result.tokens_out || 0),
      })
      return NextResponse.json({ error: 'Published deck not found' }, { status: 404 })
    }

    if (!currentDeck.qaEnabled || currentDeck.qaAutoAnswer !== true) {
      await updateQuestion(recorded.id, {
        status: 'deferred',
        gateReason: 'disabled',
        aiAnswer: null,
        confidence: result.confidence,
        retrievalTop: result.retrieval_top,
        modelUsed: result.model_used,
        tokensIn: result.tokens_in,
        tokensOut: result.tokens_out,
      })
      await meterQuestion({
        ownerId: deck.userId,
        questionId: recorded.id,
        slug,
        quota,
        tokens: (result.tokens_in || 0) + (result.tokens_out || 0),
      })
      return deferResponse(
        slug,
        recorded,
        `Automatic answers are off for this deck. I've passed your question to ${ownerName}.`,
        'disabled'
      )
    }

    if (
      currentDeck.version !== deck.version ||
      currentDeck.snapshotPresentationId !== deck.snapshotPresentationId ||
      !isCorpusUsable(currentDeck.qaCorpusStatus) ||
      currentDeck.qaCorpusVersion !== deck.version
    ) {
      await updateQuestion(recorded.id, {
        status: 'deferred',
        gateReason: 'not_ready',
        aiAnswer: null,
        confidence: result.confidence,
        retrievalTop: result.retrieval_top,
        modelUsed: result.model_used,
        tokensIn: result.tokens_in,
        tokensOut: result.tokens_out,
      })
      await meterQuestion({
        ownerId: deck.userId,
        questionId: recorded.id,
        slug,
        quota,
        tokens: (result.tokens_in || 0) + (result.tokens_out || 0),
      })
      return deferResponse(
        slug,
        recorded,
        `That isn't ready to answer automatically yet. I've passed it to ${ownerName}.`,
        'not_ready'
      )
    }

    // 16 — finalize the reserved row, meter, return the follow-up handle.
    const answered = result.outcome === 'answered' && !!result.answer
    await updateQuestion(recorded.id, {
      status: answered ? 'answered' : 'deferred',
      gateReason: result.gate_reason,
      aiAnswer: answered ? result.answer : null,
      // The FULL, tier-blind set. The owner's inbox and the audit trail need
      // every source; only the viewer projection below is filtered.
      aiCitations: result.citations as never,
      confidence: result.confidence,
      retrievalTop: result.retrieval_top,
      modelUsed: result.model_used,
      tokensIn: result.tokens_in,
      tokensOut: result.tokens_out,
    })

    await meterQuestion({
      ownerId: deck.userId,
      questionId: recorded.id,
      slug,
      quota,
      tokens: (result.tokens_in || 0) + (result.tokens_out || 0),
    })

    const { citations, provenanceLine } = citationsForViewer(result.citations, {
      slug,
      citeWebSources: currentDeck.qaCiteWebSources,
      ownerName,
    })

    // The follow-up token is returned, not set as a cookie here. The thread
    // cookie is scoped to `/p/{slug}` so it is not sent on every request in the
    // app, which also means the browser does NOT send it to this route — a
    // server-side merge would read an empty list and overwrite the asker's
    // earlier threads on every question. The panel owns the cookie instead
    // (lib/publish/qa-threads.ts), and it is the only reader.
    return NextResponse.json({
      status: answered ? 'answered' : 'deferred',
      source: 'ai',
      deferReason: answered ? undefined : result.gate_reason,
      answer: answered ? result.answer : null,
      message: answered ? null : result.defer_message,
      citations: answered ? citations : [],
      provenanceLine: answered ? provenanceLine : null,
      followUp: {
        questionId: recorded.id,
        token: recorded.token,
        url: `/p/${slug}/q/${recorded.token}`,
      },
    })
  } catch (error) {
    if (error instanceof ServiceUrlConfigError) return NextResponse.json({ error: error.message, code: error.code }, { status: 503 })
    console.error('[Publish QA] ask failed:', error)
    return NextResponse.json({ error: 'Could not process that question' }, { status: 500 })
  }
}

/**
 * The publisher's DENIALS. Publish owns this table — Researcher is never asked
 * to read it, and the knowledge/KG schema is not involved.
 *
 * Denials, not allowances, and the distinction is not academic. This previously
 * sent an ALLOW-list built from stored rows, but a row exists only for a source
 * the owner has actually toggled. Every source without a row — which is most of
 * them — was therefore treated as denied. Touching one entry in the sources
 * panel switched off every slide in the deck, retrieval returned nothing, and
 * the deck answered `no_evidence` to questions plainly covered by its own
 * slides. The publish UI meanwhile *synthesised* defaults for display, so it
 * showed everything as allowed while the filter allowed none of it.
 *
 * A caller can always enumerate what it has DENIED. It cannot enumerate
 * everything it allows, because a source it has never seen is allowed by
 * default. So the deny-list is the only shape that is correct under partial
 * knowledge.
 */
async function deniedSourceRefs(deckId: string): Promise<string[]> {
  const rows = await prisma.publishedDeckSource.findMany({
    where: { publishedDeckId: deckId, allowedForQa: false },
    select: { sourceRef: true },
  })
  return expandDeniedSlideRefs(rows.map((row) => row.sourceRef))
}

function isSerializationConflict(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const e = error as { code?: unknown; meta?: { code?: unknown } }
  return e.code === 'P2034' || e.code === '40001' || e.meta?.code === '40001'
}

async function updateQuestion(
  questionId: string,
  params: {
    status: string
    gateReason: string
    aiAnswer?: string | null
    aiCitations?: never
    confidence?: number | null
    retrievalTop?: number | null
    modelUsed?: string | null
    tokensIn?: number | null
    tokensOut?: number | null
  }
): Promise<void> {
  await prisma.deckQuestion.update({
    where: { id: questionId },
    data: {
      status: params.status,
      gateReason: params.gateReason,
      ...(params.aiAnswer !== undefined ? { aiAnswer: params.aiAnswer } : {}),
      ...(params.aiCitations !== undefined ? { aiCitations: params.aiCitations } : {}),
      ...(params.confidence !== undefined ? { confidence: params.confidence } : {}),
      ...(params.retrievalTop !== undefined ? { retrievalTop: params.retrievalTop } : {}),
      ...(params.modelUsed !== undefined ? { modelUsed: params.modelUsed } : {}),
      ...(params.tokensIn !== undefined ? { tokensIn: params.tokensIn } : {}),
      ...(params.tokensOut !== undefined ? { tokensOut: params.tokensOut } : {}),
    },
  })
}

/**
 * Charge the publisher for what was actually spent.
 *
 * Metered, never estimated, and never taken from the client. Within plan caps
 * this writes a ledger row only; past them it draws on the prepaid wallet.
 *
 * Failures here are logged and swallowed on purpose: we have already paid the
 * provider, and throwing away a good answer over a bookkeeping error would be
 * strictly worse for the asker, the publisher, and us.
 */
async function meterQuestion(params: {
  ownerId: string
  questionId: string
  slug: string
  quota: Awaited<ReturnType<typeof getQuotaStatus>>
  tokens: number
}) {
  if (params.tokens <= 0) return
  const costCents = tokensToUsdCents(params.tokens)
  if (costCents <= 0) return

  const common = {
    userId: params.ownerId,
    amountCents: costCents,
    tokens: params.tokens,
    // Idempotent: a retry of the same question cannot double-charge.
    sourceRef: `deck_qa:${params.questionId}`,
    metadata: { kind: 'deck_qa', slug: params.slug, questionId: params.questionId },
  }
  try {
    if (fitsWithinCaps(params.quota.caps, params.quota.spent, costCents)) {
      await recordPlanUsage(common)
    } else {
      await debitWallet({ ...common, reason: 'token_usage' })
    }
    await prisma.deckQuestion.update({
      where: { id: params.questionId },
      data: { costCents },
    })
  } catch (error) {
    if (error instanceof InsufficientFundsError) {
      console.warn('[Publish QA] wallet exhausted after answering:', params.questionId)
      return
    }
    console.error('[Publish QA] metering failed:', error)
  }
}
