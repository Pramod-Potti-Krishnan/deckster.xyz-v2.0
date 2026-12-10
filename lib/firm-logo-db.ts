import { randomUUID } from "crypto"
import { prisma } from "@/lib/prisma"
import { countRateEvents, recordRateEvent } from "@/lib/api-hardening"
import {
  FIRM_LOGO_DAILY_CAP,
  FIRM_LOGO_RATE_BUCKET,
  isAllowedFirmLogoUrl,
  isFirmLogoUploadServerEnabled,
} from "@/lib/firm-logo"

// CARD 4C: Flag-gated server-only DB helpers for `auth_users.firm_logo_url` and upload rate limiting.
// CRITICAL SHARED-SUPABASE SAFETY: Uses parameterized `$queryRaw` / `$executeRaw` ONLY when
// `STUDIO_FIRM_LOGO_UPLOAD_ENABLED === "true"`, so `prisma/schema.prisma` `model User` remains
// unmodified until PK approves running `ALTER TABLE auth_users ADD COLUMN IF NOT EXISTS firm_logo_url TEXT NULL`.

type RawSqlDb = Pick<typeof prisma, "$queryRaw" | "$executeRaw">

const startOfUtcDay = (now: Date): Date =>
  new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))

/**
 * Reads `auth_users.firm_logo_url` for `userId` using parameterized raw SQL.
 * Returns `null` immediately without touching the database when `STUDIO_FIRM_LOGO_UPLOAD_ENABLED` is off.
 */
export async function getUserFirmLogoUrl(
  userId: string,
  db: RawSqlDb = prisma,
  env: Record<string, string | undefined> = process.env
): Promise<string | null> {
  if (!isFirmLogoUploadServerEnabled(env)) return null
  if (!userId) return null

  const rows = await db.$queryRaw<Array<{ firm_logo_url: string | null }>>`
    SELECT firm_logo_url FROM auth_users WHERE id = ${userId} LIMIT 1
  `
  const raw = rows?.[0]?.firm_logo_url
  return typeof raw === "string" && raw.length > 0 ? raw : null
}

/**
 * Updates `auth_users.firm_logo_url` for `userId` using parameterized raw SQL.
 * Refuses to execute when `STUDIO_FIRM_LOGO_UPLOAD_ENABLED` is off, and validates any non-null URL
 * against the own-storage allowlist before writing.
 */
export async function setUserFirmLogoUrl(
  userId: string,
  firmLogoUrl: string | null,
  db: RawSqlDb = prisma,
  env: Record<string, string | undefined> = process.env
): Promise<void> {
  if (!isFirmLogoUploadServerEnabled(env)) {
    throw new Error("Firm logo upload is disabled")
  }
  if (!userId) {
    throw new Error("Missing userId")
  }
  if (firmLogoUrl !== null && !isAllowedFirmLogoUrl(firmLogoUrl)) {
    throw new Error("Firm logo URL failed own-storage allowlist")
  }

  await db.$executeRaw`
    UPDATE auth_users SET firm_logo_url = ${firmLogoUrl}, updated_at = NOW() WHERE id = ${userId}
  `
}

/**
 * Per-user daily upload rate limit (`20 / user / day` via `fe_api_rate_events`, action `'firm_logo_upload'`).
 * Records this attempt first, verifies the write landed, then counts today's UTC attempts including this one.
 * Fails closed (`'unavailable'`) on DB read/write failure.
 */
export async function takeFirmLogoUploadSlot(
  userId: string,
  now: Date = new Date(),
  deps: {
    record?: typeof recordRateEvent
    count?: typeof countRateEvents
    dailyCap?: number
  } = {}
): Promise<"ok" | "cap" | "unavailable"> {
  const record = deps.record ?? recordRateEvent
  const count = deps.count ?? countRateEvents
  const cap = deps.dailyCap ?? FIRM_LOGO_DAILY_CAP

  try {
    const attempt = randomUUID()
    await record(FIRM_LOGO_RATE_BUCKET, attempt, userId)
    const own = await count({
      bucket: FIRM_LOGO_RATE_BUCKET,
      scope: attempt,
      subject: userId,
      since: new Date(0),
    })
    if (own < 1) return "unavailable"
    const used = await count({
      bucket: FIRM_LOGO_RATE_BUCKET,
      subject: userId,
      since: startOfUtcDay(now),
    })
    return used > cap ? "cap" : "ok"
  } catch {
    return "unavailable"
  }
}
