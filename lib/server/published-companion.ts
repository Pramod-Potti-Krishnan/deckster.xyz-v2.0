import type { Prisma } from '@prisma/client'

import { STOCK_COMPANIONS } from '@/lib/avatar-primary-companion'
import { avatarTilePlaybackOn } from '@/lib/avatar-tile-playback'
import { unlockCookieName, verifyUnlockCookie } from '@/lib/publish/passcode'
import { isQaBackendConfigured } from '@/lib/publish/qa'
import { prisma } from '@/lib/prisma'
import type { PlaybackDeckGrant } from '@/lib/server/avatar-playback-access'
import { STUDIO_COMP4_HELPER_QA_ENABLED, type PublishedCompanion } from '@/lib/studio-comp4-helper-qa'

const DECK_SLUG_RE = /^[A-Za-z0-9][A-Za-z0-9-]{2,80}$/

interface CookieReader {
  get(name: string): { value: string } | undefined
}

interface PublishedCompanionRow {
  visibility: string
  passcodeHash: string | null
  companionId: string
}

export function publishedStockCompanionEnabled(): boolean {
  return STUDIO_COMP4_HELPER_QA_ENABLED && avatarTilePlaybackOn(process.env)
}

async function resolvePublishedStock(slug: string, readCookies: CookieReader) {
  if (!publishedStockCompanionEnabled() || !DECK_SLUG_RE.test(slug) || !isQaBackendConfigured()) {
    return null
  }

  try {
    const [row] = await prisma.$queryRaw<PublishedCompanionRow[]>`
      SELECT d."visibility", d."passcode_hash" AS "passcodeHash", c."companion_id" AS "companionId"
      FROM "fe_published_decks" AS d
      INNER JOIN "fe_published_deck_companions" AS c ON c."published_deck_id" = d."id"
      WHERE d."slug" = ${slug} AND d."revoked_at" IS NULL
        AND d."qa_enabled" = true AND c."answer_enabled" = true
    `
    if (!row || !['public', 'unlisted', 'restricted'].includes(row.visibility)) return null

    if (
      row.visibility === 'restricted' &&
      (!row.passcodeHash ||
        !verifyUnlockCookie(slug, row.passcodeHash, readCookies.get(unlockCookieName(slug))?.value))
    ) {
      return null
    }
    return STOCK_COMPANIONS.find((stock) => stock.id === row.companionId) ?? null
  } catch {
    // The companion table is optional during rollout. Q&A remains available.
    return null
  }
}

export async function resolvePublishedCompanion(
  slug: string,
  readCookies: CookieReader,
  purpose: 'answer' | 'present',
): Promise<PublishedCompanion | null> {
  if (purpose !== 'answer') return null
  const stock = await resolvePublishedStock(slug, readCookies)
  if (!stock) return null
  return {
    answer: true,
    present: false,
    name: stock.displayName,
    voiceId: stock.presenter_profile.voice_id,
    kind: 'stock',
  }
}

export async function resolvePublishedPortraitGrant(
  slug: string,
  readCookies: CookieReader,
): Promise<PlaybackDeckGrant | null> {
  const stock = await resolvePublishedStock(slug, readCookies)
  if (!stock) return null
  return {
    optIn: true,
    assetUrl: (kind, key) =>
      kind === 'frame' && key === `answer-${stock.id}.webp`
        ? `${stock.packBaseUrl}/icon-64.webp`
        : null,
  }
}

export async function clearPublishedCompanion(
  tx: Pick<Prisma.TransactionClient, '$queryRaw' | '$executeRaw'>,
  deckId: string,
  onlyWhileRevoked: boolean,
): Promise<void> {
  const [relation] = await tx.$queryRaw<{ installed: boolean }[]>`
    SELECT to_regclass('fe_published_deck_companions') IS NOT NULL AS "installed"
  `
  if (!relation?.installed) return
  await tx.$executeRaw`
    DELETE FROM "fe_published_deck_companions" AS companion
    USING "fe_published_decks" AS deck
    WHERE companion."published_deck_id" = ${deckId}
      AND deck."id" = companion."published_deck_id"
      AND (${!onlyWhileRevoked} OR deck."revoked_at" IS NOT NULL)
  `
}
