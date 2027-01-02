import type { Metadata } from 'next'
import { cookies } from 'next/headers'
import { notFound } from 'next/navigation'
import { prisma } from '@/lib/prisma'
import { unlockCookieName, verifyUnlockCookie } from '@/lib/publish/passcode'
import { PublishedViewer } from '@/components/published-viewer'
import { PublishPasscodeGate } from '@/components/publish-passcode-gate'
import { isQaBackendConfigured } from '@/lib/publish/qa'
import { serializeFaqForViewer } from '@/lib/publish/qa-serialize'

import { getPublicLayoutBaseUrl } from '@/lib/publish/service-urls'
import { ServiceUrlConfigError } from '@/lib/service-url'

// Slug resolution reads the database — never prerender/cache this page
export const dynamic = 'force-dynamic'

function isStudioUnpublishAlwaysClosesEnabled(): boolean {
  if (typeof window !== 'undefined') return false
  try {
    return typeof process !== 'undefined' && process.env?.STUDIO_UNPUBLISH_ALWAYS_CLOSES_ENABLED === 'true'
  } catch {
    return false
  }
}

interface PublishedDeckPageProps {
  params: Promise<{ slug: string }>
}

async function loadDeck(slug: string) {
  const deck = await prisma.publishedDeck.findUnique({
    where: { slug },
    include: { user: { select: { name: true } } },
  })
  if (!deck || deck.revokedAt) return null
  return deck
}

export async function generateMetadata({ params }: PublishedDeckPageProps): Promise<Metadata> {
  const { slug } = await params
  const deck = await loadDeck(slug)
  if (!deck) {
    return {
      title: 'Presentation not found — Deckster',
      robots: { index: false, follow: false },
    }
  }
  return {
    title: `${deck.title} — Deckster`,
    description: `${deck.slideCount} slides · Published with Deckster`,
    // Only owner-designated public decks are indexable
    ...(deck.visibility === 'public' ? {} : { robots: { index: false, follow: false } }),
  }
}

export default async function PublishedDeckPage({ params }: PublishedDeckPageProps) {
  const { slug } = await params
  const deck = await loadDeck(slug)
  if (!deck) notFound()

  // Restricted decks require the passcode-unlock cookie for this slug
  if (deck.visibility === 'restricted') {
    const cookieStore = await cookies()
    const unlockCookie = cookieStore.get(unlockCookieName(slug))?.value
    if (!verifyUnlockCookie(slug, deck.passcodeHash ?? '', unlockCookie)) {
      return <PublishPasscodeGate slug={slug} title={deck.title} />
    }
  }

  if (isStudioUnpublishAlwaysClosesEnabled()) {
    const deckId = deck.id
    try {
      const { after } = await import('next/server')
      after(async () => {
        try {
          await prisma.$transaction([
            prisma.$executeRaw`SELECT set_config('idle_in_transaction_session_timeout', '2000', true), set_config('lock_timeout', '1000', true)`,
            prisma.$executeRaw`UPDATE fe_published_decks SET view_count = view_count + 1 WHERE id = ${deckId}`,
          ])
        } catch {
          // Keep view-count failures isolated from page rendering and response completion
        }
      })
    } catch {
      // Keep view-count scheduling failures isolated from page rendering
    }
  } else {
    // Fire-and-forget view counter — rendering never waits on (or fails with) it
    prisma.publishedDeck
      .update({ where: { id: deck.id }, data: { viewCount: { increment: 1 } } })
      .catch(() => {})
  }

  const ownerName = deck.user?.name?.trim() || 'the deck owner'

  // SSR the FAQ: it is the publisher's own approved text and should be readable
  // without waiting on a fetch (or on JavaScript at all).
  const faqRows = await prisma.deckFaqItem.findMany({
    where: { publishedDeckId: deck.id, published: true },
    orderBy: [{ sortOrder: 'asc' }, { approvedAt: 'asc' }],
  })
  const initialFaq = faqRows.map((row) =>
    serializeFaqForViewer(row, {
      slug: deck.slug,
      citeWebSources: deck.qaCiteWebSources,
      ownerName,
    })
  )

  let layoutBaseUrl: string | null = null
  let layoutConfigurationError: string | undefined
  try {
    layoutBaseUrl = getPublicLayoutBaseUrl()
  } catch (error) {
    if (!(error instanceof ServiceUrlConfigError)) throw error
    layoutConfigurationError = error.message
  }

  return (
    <PublishedViewer
      title={deck.title}
      slug={deck.slug}
      layoutBaseUrl={layoutBaseUrl}
      layoutConfigurationError={layoutConfigurationError}
      snapshotPresentationId={deck.snapshotPresentationId}
      slideCount={deck.slideCount}
      allowPdf={deck.allowPdf}
      allowPptx={deck.allowPptx}
      ownerName={ownerName}
      qaEnabled={deck.qaEnabled && isQaBackendConfigured()}
      initialFaq={initialFaq}
    />
  )
}
