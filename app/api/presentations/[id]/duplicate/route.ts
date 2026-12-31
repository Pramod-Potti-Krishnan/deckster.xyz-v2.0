import crypto from 'node:crypto'
import { NextResponse } from 'next/server'

import { requireApprovedUser } from '@/lib/api-hardening'
import { prisma } from '@/lib/prisma'
import { getLayoutServiceBaseUrl } from '@/lib/publish/service-urls'
import { dbVerifiedSessionUserId } from '@/lib/studio-director-rest-sign'
import {
  executeServerDuplicateDeck,
  isStudioServerDuplicateDeckEnabled,
  mintDuplicateAdoptEntitlement,
} from '@/lib/studio-duplicate-deck-server'
import { isStudioDeckBindingsWriteEnabled, upsertDeckBinding } from '@/lib/studio-deck-bindings' // ROW5-SERVER-AUTH

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const NO_STORE = { 'Cache-Control': 'no-store' }

const COPY_SESSION_SELECT = {
  id: true,
  title: true,
  createdAt: true,
  updatedAt: true,
  currentStage: true,
  slideCount: true,
  status: true,
  finalPresentationId: true,
  finalPresentationUrl: true,
  strawmanPresentationId: true,
  strawmanPreviewUrl: true,
  blankPresentationId: true,
  blankPresentationUrl: true,
} as const

function optionalDirectorBaseUrl(): string | null {
  const raw = process.env.DIRECTOR_API_URL || process.env.NEXT_PUBLIC_DIRECTOR_API_URL || ''
  const trimmed = raw.trim().replace(/\/+$/, '')
  return trimmed || null
}

/**
 * POST /api/presentations/[id]/duplicate (PL-70 Step B Slice B1).
 *
 * Server-side Duplicate Deck orchestration gated by STUDIO_SERVER_DUPLICATE_DECK_V1_ENABLED
 * (exact "true", default off -> 404 before reading body or DB).
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!isStudioServerDuplicateDeckEnabled()) {
    return NextResponse.json({ error: 'not_enabled' }, { status: 404, headers: NO_STORE })
  }
  const notApproved = await requireApprovedUser()
  if (notApproved) return notApproved

  let rawBody: unknown
  try {
    rawBody = await req.json()
  } catch {
    return NextResponse.json({ error: 'invalid_request' }, { status: 400, headers: NO_STORE })
  }

  const { id } = await params

  const result = await executeServerDuplicateDeck({
    presentationId: id,
    rawBody,
    deps: {
      verifyUserId: () => dbVerifiedSessionUserId(),
      findSourceSession: (sessionId) =>
        prisma.chatSession.findUnique({
          where: { id: sessionId },
          select: {
            id: true,
            userId: true,
            status: true,
            title: true,
            currentStage: true,
            slideCount: true,
            finalPresentationId: true,
            finalPresentationUrl: true,
            strawmanPresentationId: true,
            strawmanPreviewUrl: true,
            blankPresentationId: true,
            blankPresentationUrl: true,
          },
        }),
      hasForeignOwner: async (pid, userId) =>
        Boolean(
          await prisma.chatSession.findFirst({
            where: {
              userId: { not: userId },
              OR: [
                { finalPresentationId: pid },
                { strawmanPresentationId: pid },
                { blankPresentationId: pid },
              ],
            },
            select: { id: true },
          }),
        ),
      findExistingCopySession: async (sessionId, userId) =>
        prisma.chatSession.findFirst({
          where: {
            id: sessionId,
            userId,
          },
          select: COPY_SESSION_SELECT,
        }),
      createCopySession: async ({ sessionId, userId, title }) =>
        prisma.chatSession.create({
          data: {
            id: sessionId,
            userId,
            title,
            currentStage: 1,
            status: 'active',
          },
          select: {
            id: true,
            title: true,
            createdAt: true,
            updatedAt: true,
            currentStage: true,
            status: true,
          },
        }),
      finalizeCopySession: async ({
        sessionId,
        userId,
        title,
        slot,
        presentationId,
        presentationUrl,
        currentStage,
        slideCount,
        lastMessageAt,
        copiedFrom,
      }) => {
        const slotFields =
          slot === 'final'
            ? { finalPresentationId: presentationId, finalPresentationUrl: presentationUrl }
            : slot === 'strawman'
              ? { strawmanPresentationId: presentationId, strawmanPreviewUrl: presentationUrl }
              : { blankPresentationId: presentationId, blankPresentationUrl: presentationUrl }

        const run = async <T>(fn: (tx: typeof prisma) => Promise<T>): Promise<T> =>
          typeof prisma.$transaction === 'function'
            ? prisma.$transaction((tx) => fn(tx as unknown as typeof prisma))
            : fn(prisma)

        return run(async (tx) => {
          const updated = await tx.chatSession.updateMany({
            where: {
              id: sessionId,
              userId,
              finalPresentationId: null,
              strawmanPresentationId: null,
              blankPresentationId: null,
            },
            data: {
              ...slotFields,
              title,
              status: 'active',
              currentStage,
              slideCount,
              lastMessageAt,
              updatedAt: lastMessageAt,
            },
          })
          if (updated.count === 0) return null
          await tx.sessionStateCache.upsert({
            where: { sessionId },
            create: {
              sessionId,
              activeVersion: slot === 'blank' ? 'strawman' : slot,
              currentStatus: { copiedFrom },
            },
            update: {
              activeVersion: slot === 'blank' ? 'strawman' : slot,
              currentStatus: { copiedFrom },
            },
          })
          if (isStudioDeckBindingsWriteEnabled()) { // ROW5-SERVER-AUTH
            await upsertDeckBinding(tx, { // ROW5-SERVER-AUTH
              sessionId, // ROW5-SERVER-AUTH
              userId, // ROW5-SERVER-AUTH
              slot, // ROW5-SERVER-AUTH
              presentationId, // ROW5-SERVER-AUTH
              source: 'duplicate', // ROW5-SERVER-AUTH
            }) // ROW5-SERVER-AUTH
          } // ROW5-SERVER-AUTH
          return tx.chatSession.findFirst({
            where: { id: sessionId, userId },
            select: COPY_SESSION_SELECT,
          })
        })
      },
      softDeleteSession: async (sessionId, userId) => {
        const updated = await prisma.chatSession.updateMany({
          where: {
            id: sessionId,
            userId,
            status: { not: 'deleted' },
            finalPresentationId: null,
            strawmanPresentationId: null,
            blankPresentationId: null,
          },
          data: { status: 'deleted', updatedAt: new Date() },
        })
        return updated.count > 0
      },
      layoutServiceToken: () => process.env.LAYOUT_SERVICE_TOKEN?.trim() || null,
      layoutBaseUrl: () => getLayoutServiceBaseUrl().replace(/\/+$/, ''),
      directorBaseUrl: optionalDirectorBaseUrl,
      directorEntitlementHeader: ({ userId, path }) =>
        mintDuplicateAdoptEntitlement({ sub: userId, path }),
      fetch: (input, init) =>
        fetch(input, { ...init, signal: AbortSignal.timeout(15_000) }),
      newId: () => crypto.randomUUID(),
      now: () => new Date(),
    },
  })

  return NextResponse.json(result.body, { status: result.status, headers: NO_STORE })
}
