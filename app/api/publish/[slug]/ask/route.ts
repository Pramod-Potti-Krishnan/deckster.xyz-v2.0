import { ServiceUrlConfigError } from '@/lib/service-url'
/**
 * POST /api/publish/[slug]/ask — the public Q&A endpoint.
 *
 * Invariants:
 * 1. Cheap gates and serializable slot reservation run BEFORE any model call.
 *    Each new submission carries a client-generated request UUID (required for
 *    automatic answers) stored as a prefixed `DeckQuestion` primary key so
 *    duplicate retries return 409 "Already submitted" with ZERO tokens, text,
 *    or second model call.
 * 2. On EVERY question, current explicit `file-v1:<uuid>` document grants are
 *    read fresh and sent separately from denied slide refs.
 * 3. Snapshot check is bounded to 2s here, and total preflight is bounded to 3s
 *    before the 25s Researcher call (never retried after timeout).
 * 4. Link, access, snapshot, BOTH versions (`version` and `qaCorpusVersion`),
 *    readiness, and automatic consent are rechecked BEFORE saving and returning
 *    for BOTH FAQ and AI answers. On any change, answer and citations are
 *    suppressed while preserving the reserved follow-up.
 */

import { randomUUID } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { getServerSession } from 'next-auth'
import { Prisma } from '@prisma/client'
import { authOptions } from '@/lib/auth-options'
import { prisma } from '@/lib/prisma'
import { unlockCookieName, verifyUnlockCookie } from '@/lib/publish/passcode'
import { getPresentationJson } from '@/lib/publish/layout'
import { citationsForViewer } from '@/lib/publish/qa-citations'
import {
  askResearcher,
  isQaBackendConfigured,
  type QaCostOwnerContext,
  type QaEmbeddingUsageRecord,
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
import {
  expandDeniedSlideRefs,
  isCanonicalDocumentRef,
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

/** Pre-flight estimate. Actual charge is always the metered usage Researcher reports. */
const EST_TOKENS = 3000
/** Ask-path bound on reading snapshot JSON (background work keeps 30s). */
const ASK_SNAPSHOT_TIMEOUT_MS = 2_000
/** Defer if preflight exceeds 3s before the 25s Researcher call. */
const ASK_PREFLIGHT_BUDGET_MS = 3_000
const REQUEST_ID_PREFIX = 'qa-req:'
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function parseRequestUuid(raw: unknown): { present: boolean; uuid: string | null } {
  if (raw === undefined || raw === null || raw === '') {
    return { present: false, uuid: null }
  }
  if (typeof raw !== 'string') {
    return { present: true, uuid: null }
  }
  const trimmed = raw.trim().toLowerCase()
  if (!UUID_RE.test(trimmed)) {
    return { present: true, uuid: null }
  }
  return { present: true, uuid: trimmed }
}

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

interface InitialDeckSnapshot {
  id: string
  snapshotPresentationId: string
  version: number
  visibility: string
  passcodeHash: string | null
  qaCorpusVersion: number | null
}

type RecheckVerdict =
  | {
      ok: true
      qaCiteWebSources: boolean
    }
  | {
      ok: false
      httpStatus: 200 | 401 | 404
      gateReason: 'disabled' | 'not_ready'
      message: string
    }

async function recheckDeckForAnswer(params: {
  deck: InitialDeckSnapshot
  slug: string
  unlockCookie: string | undefined
  ownerName: string
}): Promise<RecheckVerdict> {
  const currentDeck = await prisma.publishedDeck.findUnique({
    where: { id: params.deck.id },
    select: {
      snapshotPresentationId: true,
      version: true,
      visibility: true,
      passcodeHash: true,
      revokedAt: true,
      qaEnabled: true,
      qaAutoAnswer: true,
      qaCorpusStatus: true,
      qaCorpusVersion: true,
      qaCiteWebSources: true,
    },
  })

  // 1. Link active
  if (!currentDeck || currentDeck.revokedAt) {
    return {
      ok: false,
      httpStatus: 404,
      gateReason: 'disabled',
      message: 'Published deck not found',
    }
  }

  // 2. Access (visibility / passcode)
  if (currentDeck.visibility === 'restricted') {
    if (!verifyUnlockCookie(params.slug, currentDeck.passcodeHash ?? '', params.unlockCookie)) {
      return {
        ok: false,
        httpStatus: 401,
        gateReason: 'disabled',
        message: 'This deck is passcode-protected. Unlock it first.',
      }
    }
  }

  // 3. Automatic consent
  if (!currentDeck.qaEnabled || currentDeck.qaAutoAnswer !== true) {
    return {
      ok: false,
      httpStatus: 200,
      gateReason: 'disabled',
      message: `Automatic answers are off for this deck. I've passed your question to ${params.ownerName}.`,
    }
  }

  // 4. Access change, snapshot, BOTH versions, and readiness
  if (
    currentDeck.visibility !== params.deck.visibility ||
    currentDeck.passcodeHash !== params.deck.passcodeHash ||
    currentDeck.snapshotPresentationId !== params.deck.snapshotPresentationId ||
    currentDeck.version !== params.deck.version ||
    !isCorpusUsable(currentDeck.qaCorpusStatus) ||
    currentDeck.qaCorpusVersion == null ||
    currentDeck.qaCorpusVersion <= 0 ||
    currentDeck.qaCorpusVersion !== params.deck.qaCorpusVersion
  ) {
    return {
      ok: false,
      httpStatus: 200,
      gateReason: 'not_ready',
      message: `That isn't ready to answer automatically yet. I've passed it to ${params.ownerName}.`,
    }
  }

  return { ok: true, qaCiteWebSources: currentDeck.qaCiteWebSources }
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    const preflightStartedAt = Date.now()
    const { slug } = await params

    // 1 — global kill switch.
    if (!isQaBackendConfigured()) {
      return NextResponse.json(
        { error: 'Q&A is not available on this deployment' },
        { status: 503 }
      )
    }

    // 2 — the deck must exist and still be published.
    const costOwnerOn = isCostOwnerEnabled()
    const deck = await prisma.publishedDeck.findUnique({
      where: { slug },
      select: {
        id: true,
        userId: true,
        ...(costOwnerOn ? { sessionId: true as const } : {}),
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

    // 3 — restricted decks: require valid unlock cookie.
    let unlockCookie: string | undefined
    if (deck.visibility === 'restricted') {
      const cookieStore = await cookies()
      unlockCookie = cookieStore.get(unlockCookieName(slug))?.value
      if (!verifyUnlockCookie(slug, deck.passcodeHash ?? '', unlockCookie)) {
        return NextResponse.json(
          { error: 'This deck is passcode-protected. Unlock it first.' },
          { status: 401 }
        )
      }
    }

    // 4 — per-deck opt-in.
    if (!deck.qaEnabled) {
      return NextResponse.json(
        { error: 'Q&A is not enabled for this deck' },
        { status: 403 }
      )
    }

    // 5 — body whitelist: question, email, name, requestId.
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

    // Request UUID idempotency key: required for automatic answers; ask older
    // clients to reload before submitting.
    const parsedReq = parseRequestUuid(body.requestId)
    if (parsedReq.present && !parsedReq.uuid) {
      return NextResponse.json(
        { error: 'Please reload this page before submitting your question.', code: 'RELOAD_REQUIRED' },
        { status: 400 }
      )
    }
    if (!parsedReq.uuid && deck.qaAutoAnswer === true) {
      return NextResponse.json(
        { error: 'Please reload this page before submitting your question.', code: 'RELOAD_REQUIRED' },
        { status: 400 }
      )
    }
    const questionId = `${REQUEST_ID_PREFIX}${parsedReq.uuid ?? randomUUID()}`

    const askerEmail =
      typeof body.email === 'string' && body.email.trim() ? body.email.trim().slice(0, 254) : null
    const askerName =
      typeof body.name === 'string' && body.name.trim() ? body.name.trim().slice(0, 80) : null

    const ownerName = deck.user?.name?.trim() || 'the deck owner'
    const ipHash = hashAskerIp(clientIpFrom(request.headers))

    let isOwner = false
    try {
      const session = await getServerSession(authOptions)
      if (session?.user?.id) isOwner = session.user.id === deck.userId
    } catch (error) {
      console.error('[Publish QA] owner check failed, treating as anonymous:', error)
    }

    // 6/7/8 — serializable count + deferred reservation under prefixed UUID PK.
    // Retries serialization conflict once, then 429. Duplicate PK create returns
    // 409 "Already submitted" with ZERO tokens, text, or Researcher calls.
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

            // Follow-up token stays server-generated and independent of requestId.
            const token = newFollowUpToken()
            const row = await tx.deckQuestion.create({
              data: {
                id: questionId,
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
        if (isUniqueConstraintViolation(error)) {
          return NextResponse.json({ error: 'Already submitted' }, { status: 409 })
        }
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

    // 10 — automatic-answer consent. Never treat missing choice as consent.
    if (deck.qaAutoAnswer !== true || !parsedReq.uuid) {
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

    // 11 — corpus readiness (`consent_ready`) and positive `qaCorpusVersion`.
    // Note: ordinary settings (PDF, PPTX, etc.) advance `deck.version` while
    // retaining `deck.qaCorpusVersion`, so we require positive `qaCorpusVersion`
    // and `consent_ready` without requiring `qaCorpusVersion === deck.version`.
    if (
      !isCorpusUsable(deck.qaCorpusStatus) ||
      deck.qaCorpusVersion == null ||
      !Number.isSafeInteger(deck.qaCorpusVersion) ||
      deck.qaCorpusVersion <= 0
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

    // 11b — confirm published snapshot is stripped (bounded to 2s on ask path).
    const snapshot = deck.snapshotPresentationId
      ? await getPresentationJson(deck.snapshotPresentationId, ASK_SNAPSHOT_TIMEOUT_MS)
      : null
    if (!isSnapshotStripped(snapshot) || Date.now() - preflightStartedAt > ASK_PREFLIGHT_BUDGET_MS) {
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

    // 12 — owner-written FAQ short-circuit (only when On & consent_ready).
    // Rechecks link, access, snapshot, both versions, readiness, and consent
    // BEFORE saving and returning.
    const faqs = await prisma.deckFaqItem.findMany({
      where: { publishedDeckId: deck.id, published: true },
      select: { id: true, question: true, answer: true, citations: true, approvedByName: true },
    })
    const faqHit = matchFaq(question, faqs)
    if (faqHit) {
      const faqCheck = await recheckDeckForAnswer({
        deck,
        slug,
        unlockCookie,
        ownerName,
      })
      if (!faqCheck.ok) {
        await updateQuestion(recorded.id, {
          status: 'deferred',
          gateReason: faqCheck.gateReason,
          aiAnswer: null,
          aiCitations: [] as never,
        })
        if (faqCheck.httpStatus === 404) {
          return NextResponse.json({ error: faqCheck.message }, { status: 404 })
        }
        if (faqCheck.httpStatus === 401) {
          return NextResponse.json({ error: faqCheck.message }, { status: 401 })
        }
        return deferResponse(slug, recorded, faqCheck.message, faqCheck.gateReason)
      }

      await updateQuestion(recorded.id, {
        status: 'answered',
        gateReason: 'faq',
        aiAnswer: faqHit.answer,
        aiCitations: (faqHit.citations ?? undefined) as never,
      })
      const { citations, provenanceLine } = citationsForViewer(
        faqHit.citations as never,
        { slug, citeWebSources: faqCheck.qaCiteWebSources, ownerName }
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

    // 9 — spend pre-flight (after free FAQ short-circuit, before Researcher call).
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

    // 13 — read current explicit document grants and denied slide refs fresh
    // on EVERY question. Enforce 3-second preflight budget before the 25s call.
    const { allowedDocumentRefs, excludedSlideRefs } = await currentDeckSourceGrants(deck.id)
    if (Date.now() - preflightStartedAt > ASK_PREFLIGHT_BUDGET_MS) {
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

    // 14 — single Researcher answer call (25s timeout, never retried).
    const costOwner: QaCostOwnerContext | null = costOwnerOn
      ? {
          publisherUserId: deck.userId,
          studioSessionId: (deck as { sessionId?: string | null }).sessionId ?? '',
          snapshotPresentationId: deck.snapshotPresentationId,
          traceId: recorded.id,
        }
      : null
    if (costOwnerOn && !hasValidCostOwner(costOwner)) {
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
        allowedDocumentRefs,
        excludedSourceRefs: excludedSlideRefs,
        ...(costOwner ? { costOwner } : {}),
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

    // 15 — recheck link, access, snapshot, BOTH versions, readiness, and
    // automatic consent BEFORE saving and returning.
    const aiCheck = await recheckDeckForAnswer({
      deck,
      slug,
      unlockCookie,
      ownerName,
    })

    if (!aiCheck.ok) {
      await updateQuestion(recorded.id, {
        status: 'deferred',
        gateReason: aiCheck.gateReason,
        aiAnswer: null,
        aiCitations: [] as never,
        confidence: result.confidence,
        retrievalTop: result.retrieval_top,
        modelUsed: result.model_used,
        tokensIn: result.tokens_in,
        tokensOut: result.tokens_out,
      })
      if (costOwnerOn && Array.isArray(result.embedding_usage) && result.embedding_usage.length > 0) {
        await meterEmbeddingUsage({
          ownerId: deck.userId,
          slug,
          questionId: recorded.id,
          quota,
          records: result.embedding_usage,
        })
      }
      await meterQuestion({
        ownerId: deck.userId,
        questionId: recorded.id,
        slug,
        quota,
        tokens: (result.tokens_in || 0) + (result.tokens_out || 0),
      })
      if (aiCheck.httpStatus === 404) {
        return NextResponse.json({ error: aiCheck.message }, { status: 404 })
      }
      if (aiCheck.httpStatus === 401) {
        return NextResponse.json({ error: aiCheck.message }, { status: 401 })
      }
      return deferResponse(slug, recorded, aiCheck.message, aiCheck.gateReason)
    }

    // 16 — finalize reserved row, meter ONCE against recorded.id, project safely.
    const answered = result.outcome === 'answered' && !!result.answer
    await updateQuestion(recorded.id, {
      status: answered ? 'answered' : 'deferred',
      gateReason: result.gate_reason,
      aiAnswer: answered ? result.answer : null,
      aiCitations: (answered ? result.citations : []) as never,
      confidence: result.confidence,
      retrievalTop: result.retrieval_top,
      modelUsed: result.model_used,
      tokensIn: result.tokens_in,
      tokensOut: result.tokens_out,
    })

    if (costOwnerOn && Array.isArray(result.embedding_usage) && result.embedding_usage.length > 0) {
      await meterEmbeddingUsage({
        ownerId: deck.userId,
        slug,
        questionId: recorded.id,
        quota,
        records: result.embedding_usage,
      })
    }

    await meterQuestion({
      ownerId: deck.userId,
      questionId: recorded.id,
      slug,
      quota,
      tokens: (result.tokens_in || 0) + (result.tokens_out || 0),
    })

    const { citations, provenanceLine } = citationsForViewer(result.citations, {
      slug,
      citeWebSources: aiCheck.qaCiteWebSources,
      ownerName,
    })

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
    if (error instanceof ServiceUrlConfigError) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: 503 })
    }
    console.error('[Publish QA] ask failed:', error)
    return NextResponse.json({ error: 'Could not process that question' }, { status: 500 })
  }
}

/**
 * Read current explicit document grants (`file-v1:<uuid>`) and slide denials
 * separately for this deck on every question.
 */
async function currentDeckSourceGrants(deckId: string): Promise<{
  allowedDocumentRefs: string[]
  excludedSlideRefs: string[]
}> {
  const rows = await prisma.publishedDeckSource.findMany({
    where: { publishedDeckId: deckId },
    select: { sourceRef: true, sourceKind: true, allowedForQa: true },
  })
  const allowedDocs = new Set<string>()
  const deniedSlides: string[] = []
  for (const row of rows) {
    const kind = (row.sourceKind || '').trim().toLowerCase()
    if (kind === 'document') {
      if (row.allowedForQa === true && isCanonicalDocumentRef(row.sourceRef)) {
        allowedDocs.add(row.sourceRef)
      }
    } else if (kind === 'deck') {
      if (row.allowedForQa === false) {
        deniedSlides.push(row.sourceRef)
      }
    }
  }
  return {
    allowedDocumentRefs: [...allowedDocs].sort(),
    excludedSlideRefs: expandDeniedSlideRefs(deniedSlides),
  }
}

function isSerializationConflict(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const e = error as { code?: unknown; meta?: { code?: unknown } }
  return e.code === 'P2034' || e.code === '40001' || e.meta?.code === '40001'
}

function isUniqueConstraintViolation(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const e = error as { code?: unknown; meta?: { code?: unknown } }
  return e.code === 'P2002' || e.code === '23505' || e.meta?.code === '23505'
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

async function meterEmbeddingUsage(params: {
  ownerId: string
  slug: string
  questionId: string
  quota: Awaited<ReturnType<typeof getQuotaStatus>>
  records: readonly QaEmbeddingUsageRecord[]
}) {
  if (typeof process !== 'undefined' && process.env?.WALLET_DEBIT_SOURCE === 'router') {
    return
  }
  const seen = new Set<string>()
  for (const record of params.records) {
    if (record?.billed_by_router === true) continue
    const sourceRef = embeddingUsageKey(record)
    if (!sourceRef || seen.has(sourceRef)) continue
    seen.add(sourceRef)
    const costCents = tokensToUsdCents(record.tokens)
    if (costCents <= 0) continue
    const common = {
      userId: params.ownerId,
      amountCents: costCents,
      tokens: record.tokens,
      sourceRef,
      metadata: {
        kind: 'deck_qa_embed',
        slug: params.slug,
        questionId: params.questionId,
        operation: record.operation,
        version: record.version,
        batch: record.batch,
        requestId: record.request_id,
      },
    }
    try {
      if (fitsWithinCaps(params.quota.caps, params.quota.spent, costCents)) {
        await recordPlanUsage(common)
      } else {
        await debitWallet({ ...common, reason: 'token_usage' })
      }
    } catch (error) {
      if (error instanceof InsufficientFundsError) {
        console.warn('[Publish QA] wallet exhausted metering embedding:', sourceRef)
        continue
      }
      console.error('[Publish QA] embedding metering failed:', sourceRef, error)
    }
  }
}

async function meterQuestion(params: {
  ownerId: string
  questionId: string
  slug: string
  quota: Awaited<ReturnType<typeof getQuotaStatus>>
  tokens: number
}) {
  if (isCostOwnerEnabled() && typeof process !== 'undefined' && process.env?.WALLET_DEBIT_SOURCE === 'router') {
    return
  }
  if (params.tokens <= 0) return
  const costCents = tokensToUsdCents(params.tokens)
  if (costCents <= 0) return

  const common = {
    userId: params.ownerId,
    amountCents: costCents,
    tokens: params.tokens,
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
