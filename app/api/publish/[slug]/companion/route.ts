import { createHash } from 'node:crypto'

import { STOCK_COMPANION_IDS, type StockCompanionId } from '@/lib/avatar-primary-companion'
import { prisma } from '@/lib/prisma'
import { requireDeckOwner } from '@/lib/publish/qa-owner'
import { publishedStockCompanionEnabled } from '@/lib/server/published-companion'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

type Context = { params: Promise<{ slug: string }> }
type Deck = { id: string; slug: string; version: number; qaEnabled: boolean }
type Settings = { answerEnabled: boolean; companionId: StockCompanionId; updatedAt: Date }

function response(body: object, status = 200, etag?: string) {
  const headers = new Headers({ 'Cache-Control': 'private, no-store' })
  if (etag) headers.set('ETag', etag)
  return Response.json(body, { status, headers })
}

function notFound() {
  return response({ error: 'Not found' }, 404)
}

function trustedWrite(request: Request): boolean {
  if (request.headers.get('Content-Type')?.split(';', 1)[0].trim().toLowerCase() !== 'application/json') {
    return false
  }
  const configured = process.env.NEXTAUTH_URL || process.env.NEXT_PUBLIC_APP_URL
  if (!configured) return false
  try {
    const url = new URL(configured)
    return (url.protocol === 'https:' || url.protocol === 'http:') &&
      request.headers.get('Origin') === url.origin
  } catch {
    return false
  }
}

function parseInput(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const input = value as Record<string, unknown>
  if (Object.keys(input).length !== 3 || typeof input.answerEnabled !== 'boolean' || input.presentEnabled !== false) {
    return null
  }
  const companionId = STOCK_COMPANION_IDS.find((id) => id === input.companionId)
  return companionId ? { answerEnabled: input.answerEnabled, companionId } : null
}

function settingsResponse(deck: Deck, settings?: Settings) {
  const answerEnabled = settings?.answerEnabled ?? false
  const companionId = settings?.companionId ?? 'felix'
  const revision = createHash('sha256')
    .update(JSON.stringify([deck.id, deck.slug, deck.version, deck.qaEnabled, settings?.updatedAt, answerEnabled, companionId]))
    .digest('hex')
  const etag = `"${revision}"`
  return { answerEnabled, presentEnabled: false, companionId, etag }
}

export async function GET(_request: Request, { params }: Context) {
  if (!publishedStockCompanionEnabled()) return notFound()
  try {
    const { slug } = await params
    const owner = await requireDeckOwner(slug)
    if (owner.error || owner.deck.revokedAt) return notFound()
    const [row] = await prisma.$queryRaw<(Deck & {
      answerEnabled: Settings['answerEnabled'] | null
      companionId: Settings['companionId'] | null
      updatedAt: Date | null
    })[]>`
      SELECT d."id", d."slug", d."version", d."qa_enabled" AS "qaEnabled",
        c."answer_enabled" AS "answerEnabled", c."companion_id" AS "companionId", c."updated_at" AS "updatedAt"
      FROM "fe_published_decks" AS d
      LEFT JOIN "fe_published_deck_companions" AS c ON c."published_deck_id" = d."id"
      WHERE d."id" = ${owner.deck.id} AND d."slug" = ${slug} AND d."user_id" = ${owner.userId}
        AND d."revoked_at" IS NULL
    `
    if (!row) return notFound()
    if (row.updatedAt && (!row.companionId || !STOCK_COMPANION_IDS.includes(row.companionId))) {
      return response({ error: 'Companion settings unavailable' }, 503)
    }
    const current = row.updatedAt && row.companionId && row.answerEnabled !== null
      ? { answerEnabled: row.answerEnabled, companionId: row.companionId, updatedAt: row.updatedAt }
      : undefined
    const { etag, ...settings } = settingsResponse(row, current)
    return response(settings, 200, etag)
  } catch {
    return response({ error: 'Companion settings unavailable' }, 503)
  }
}

export async function PUT(request: Request, { params }: Context) {
  if (!publishedStockCompanionEnabled() || !trustedWrite(request)) return notFound()
  try {
    const { slug } = await params
    const owner = await requireDeckOwner(slug)
    if (owner.error || owner.deck.revokedAt) return notFound()
    const input = parseInput(await request.json().catch(() => null))
    const expected = request.headers.get('If-Match')
    if (!input || !expected) return response({ error: 'Invalid companion settings' }, 400)

    return await prisma.$transaction(async (tx) => {
      const [deck] = await tx.$queryRaw<Deck[]>`
        SELECT "id", "slug", "version", "qa_enabled" AS "qaEnabled"
        FROM "fe_published_decks"
        WHERE "id" = ${owner.deck.id} AND "slug" = ${slug} AND "user_id" = ${owner.userId}
          AND "revoked_at" IS NULL
        FOR UPDATE
      `
      if (!deck) return notFound()
      if (input.answerEnabled && !deck.qaEnabled) {
        return response({ error: 'Turn on deck questions first' }, 409)
      }

      const [current] = await tx.$queryRaw<Settings[]>`
        SELECT "answer_enabled" AS "answerEnabled", "companion_id" AS "companionId", "updated_at" AS "updatedAt"
        FROM "fe_published_deck_companions" WHERE "published_deck_id" = ${deck.id}
      `
      if (settingsResponse(deck, current).etag !== expected) {
        return response({ error: 'Companion settings changed. Reload and try again.' }, 409)
      }

      const [saved] = await tx.$queryRaw<Settings[]>`
        INSERT INTO "fe_published_deck_companions" ("published_deck_id", "answer_enabled", "present_enabled", "companion_id")
        VALUES (${deck.id}, ${input.answerEnabled}, false, ${input.companionId})
        ON CONFLICT ("published_deck_id") DO UPDATE SET
          "answer_enabled" = EXCLUDED."answer_enabled", "present_enabled" = false,
          "companion_id" = EXCLUDED."companion_id",
          "updated_at" = GREATEST(CURRENT_TIMESTAMP, "fe_published_deck_companions"."updated_at" + INTERVAL '1 millisecond')
        RETURNING "answer_enabled" AS "answerEnabled", "companion_id" AS "companionId", "updated_at" AS "updatedAt"
      `
      if (!saved) throw new Error('Companion settings were not saved')
      const { etag, ...settings } = settingsResponse(deck, saved)
      return response(settings, 200, etag)
    }, { isolationLevel: 'ReadCommitted' })
  } catch {
    return response({ error: 'Companion settings unavailable' }, 503)
  }
}
