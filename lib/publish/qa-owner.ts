/**
 * Owner-route guard for published-deck Q&A.
 *
 * Seven routes let a signed-in user read questions asked on their deck, answer
 * them, and publish text under their own name. Every one of them needs the same
 * two checks, and getting either wrong on any single route exposes another
 * publisher's inbox. So they live here once rather than being retyped seven
 * times.
 */

import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth-options'
import { prisma } from '@/lib/prisma'

export interface OwnedDeck {
  id: string
  slug: string
  userId: string
  sessionId: string
  snapshotPresentationId: string
  title: string
  version: number
  revokedAt: Date | null
  qaEnabled: boolean
  qaAutoAnswer: boolean
  qaCiteWebSources: boolean
  qaCorpusStatus: string
  qaCorpusVersion: number | null
  ownerName: string
  /** Server-only verified account email (upload identity); never send to public routes. */
  ownerEmail: string | null
}

export type DeckUploadContextResult =
  | {
      ok: true
      sessionIds: string[]
      ownerUserId: string
      ownerEmail: string | null
    }
  | {
      ok: false
      reason: 'owner_mismatch' | 'session_not_found'
    }

/**
 * Derive Researcher upload session IDs strictly from the owned PublishedDeck
 * and ChatSession, checking BOTH user IDs.
 *
 * Current direct uploads use the chat session ID. Older uploads may live under
 * that chat session's distinct `geminiStoreId`. Never accept a session ID from
 * the browser.
 */
export async function resolveOwnedDeckUploadContext(
  deck: {
    userId: string
    sessionId: string
    ownerEmail?: string | null
  },
  expectedUserId?: string
): Promise<DeckUploadContextResult> {
  const ownerUserId = typeof deck.userId === 'string' ? deck.userId.trim() : ''
  const sessionId = typeof deck.sessionId === 'string' ? deck.sessionId.trim() : ''
  if (!ownerUserId || !sessionId) {
    return { ok: false, reason: 'owner_mismatch' }
  }
  if (expectedUserId !== undefined && ownerUserId !== expectedUserId) {
    return { ok: false, reason: 'owner_mismatch' }
  }

  const chatSession = await prisma.chatSession.findUnique({
    where: { id: sessionId },
    select: {
      id: true,
      userId: true,
      geminiStoreId: true,
    },
  })
  if (!chatSession) {
    return { ok: false, reason: 'session_not_found' }
  }
  if (
    chatSession.userId !== ownerUserId ||
    (expectedUserId !== undefined && chatSession.userId !== expectedUserId)
  ) {
    return { ok: false, reason: 'owner_mismatch' }
  }

  const sessionIds: string[] = [chatSession.id]
  const legacyStoreId =
    typeof chatSession.geminiStoreId === 'string' ? chatSession.geminiStoreId.trim() : ''
  if (legacyStoreId && legacyStoreId !== chatSession.id) {
    sessionIds.push(legacyStoreId)
  }

  const ownerEmail =
    typeof deck.ownerEmail === 'string' && deck.ownerEmail.trim()
      ? deck.ownerEmail.trim()
      : null

  return {
    ok: true,
    sessionIds,
    ownerUserId,
    ownerEmail,
  }
}

/**
 * Resolve the deck and prove the caller owns it.
 *
 * A revoked deck is still owned: the owner must be able to read the questions
 * that came in before they unpublished, and to answer them. Public routes
 * reject revoked decks; owner routes do not.
 */
export async function requireDeckOwner(
  slug: string
): Promise<{ deck: OwnedDeck; userId: string; error?: undefined } | { error: NextResponse }> {
  const session = await getServerSession(authOptions)
  if (!session?.user?.email) {
    return { error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) }
  }

  const [user, deck] = await Promise.all([
    prisma.user.findUnique({
      where: { email: session.user.email },
      select: { id: true, name: true, email: true },
    }),
    prisma.publishedDeck.findUnique({
      where: { slug },
      select: {
        id: true,
        slug: true,
        userId: true,
        sessionId: true,
        snapshotPresentationId: true,
        title: true,
        version: true,
        revokedAt: true,
        qaEnabled: true,
        qaAutoAnswer: true,
        qaCiteWebSources: true,
        qaCorpusStatus: true,
        qaCorpusVersion: true,
        user: { select: { name: true, email: true } },
      },
    }),
  ])

  if (!user) {
    return { error: NextResponse.json({ error: 'User not found' }, { status: 404 }) }
  }
  // Same 404 for "no such deck" and "not yours": a slug is a capability token,
  // and distinguishing the two would turn this route into an oracle that
  // confirms which slugs exist.
  if (!deck || deck.userId !== user.id) {
    return { error: NextResponse.json({ error: 'Published deck not found' }, { status: 404 }) }
  }

  return {
    userId: user.id,
    deck: {
      id: deck.id,
      slug: deck.slug,
      userId: deck.userId,
      sessionId: deck.sessionId,
      snapshotPresentationId: deck.snapshotPresentationId,
      title: deck.title,
      version: deck.version,
      revokedAt: deck.revokedAt,
      qaEnabled: deck.qaEnabled,
      qaAutoAnswer: deck.qaAutoAnswer,
      qaCiteWebSources: deck.qaCiteWebSources,
      qaCorpusStatus: deck.qaCorpusStatus,
      qaCorpusVersion: deck.qaCorpusVersion,
      ownerName: deck.user?.name?.trim() || user.name?.trim() || 'the deck owner',
      ownerEmail: deck.user?.email?.trim() || user.email?.trim() || null,
    },
  }
}

/**
 * Load a question that belongs to this deck.
 *
 * Scoped by BOTH id and deck: an id alone is a global key, so without the deck
 * clause an owner could answer or delete a question asked on somebody else's
 * deck by pasting its id into their own deck's URL.
 */
export async function findOwnedQuestion(deckId: string, questionId: string) {
  return prisma.deckQuestion.findFirst({
    where: { id: questionId, publishedDeckId: deckId },
  })
}

export async function findOwnedFaq(deckId: string, faqId: string) {
  return prisma.deckFaqItem.findFirst({
    where: { id: faqId, publishedDeckId: deckId },
  })
}

/** Bound free text from an owner form. Long enough for a real answer, short
 *  enough that the column is not an upload target. */
export function validateOwnerText(value: unknown, maxLength: number): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  if (!trimmed || trimmed.length > maxLength) return null
  return trimmed
}
