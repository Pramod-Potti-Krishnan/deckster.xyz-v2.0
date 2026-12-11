import { createClient } from "@supabase/supabase-js"
import { randomUUID } from "crypto" // CARD4-FIRM-LOGO
import { requireServiceUrl } from "@/lib/service-url"
import { // CARD4-FIRM-LOGO
  FIRM_LOGO_BUCKET as CARD4_FIRM_LOGO_BUCKET, // CARD4-FIRM-LOGO
  FIRM_LOGO_MIME_TO_EXT, // CARD4-FIRM-LOGO
  isAllowedFirmLogoUrl, // CARD4-FIRM-LOGO
  isSafeFirmLogoUserId, // CARD4-FIRM-LOGO
  isValidFirmLogoObjectPath, // CARD4-FIRM-LOGO
  type FirmLogoMime, // CARD4-FIRM-LOGO
} from "@/lib/firm-logo" // CARD4-FIRM-LOGO

/**
 * Supabase server-side client for Storage operations only.
 *
 * Required env vars:
 *   NEXT_PUBLIC_SUPABASE_URL   — project URL (e.g. https://xxx.supabase.co)
 *   SUPABASE_SERVICE_ROLE_KEY  — service-role key (server only, never expose)
 *
 * Bucket setup (one-time via Supabase Dashboard):
 *   1. Create a public bucket named "avatars"
 *   2. Add RLS policy: authenticated users can INSERT/UPDATE/DELETE
 *      their own files (path prefix = user id)
 */

let _client: ReturnType<typeof createClient> | null = null
let _clientUrl: string | null = null
let _clientKey: string | null = null

function getSupabaseAdmin() {
  const url = requireServiceUrl("Supabase Storage", [
    { name: "NEXT_PUBLIC_SUPABASE_URL", value: process.env.NEXT_PUBLIC_SUPABASE_URL },
  ])
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY

  if (!url || !key) {
    throw new Error(
      "[supabase-storage] Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY"
    )
  }

  if (_client && _clientUrl === url && _clientKey === key) return _client

  _client = createClient(url, key, {
    auth: { persistSession: false },
  })
  _clientUrl = url
  _clientKey = key
  return _client
}

const BUCKET = "avatars"

/**
 * Upload a user avatar to Supabase Storage.
 * Path: `avatars/{userId}/avatar.{ext}`
 * Returns the public URL of the uploaded file.
 */
export async function uploadAvatar(
  userId: string,
  file: Buffer,
  contentType: string
): Promise<string> {
  const supabase = getSupabaseAdmin()

  const ext = contentType.split("/")[1] || "png"
  const path = `${userId}/avatar.${ext}`

  const { error } = await supabase.storage
    .from(BUCKET)
    .upload(path, file, {
      contentType,
      upsert: true, // overwrite existing avatar
    })

  if (error) {
    throw new Error(`[supabase-storage] Upload failed: ${error.message}`)
  }

  const {
    data: { publicUrl },
  } = supabase.storage.from(BUCKET).getPublicUrl(path)

  // Append cache-buster so browsers pick up the new avatar
  return `${publicUrl}?t=${Date.now()}`
}

// CARD4-FIRM-LOGO START
export const FIRM_LOGO_BUCKET = CARD4_FIRM_LOGO_BUCKET

/**
 * Upload a user's firm logo to Supabase Storage (`firm-logos/{userId}/{uuid}.{png|jpg}`).
 * Uses an opaque UUID key with `upsert: false` so prior logo objects are retained on replace
 * and previously published decks never break.
 */
export async function uploadFirmLogo(
  userId: string,
  bytes: Uint8Array | Buffer,
  mime: FirmLogoMime
): Promise<{ objectPath: string; publicUrl: string }> {
  if (!isSafeFirmLogoUserId(userId)) {
    throw new Error("[supabase-storage] Invalid user id for firm logo upload")
  }
  const ext = FIRM_LOGO_MIME_TO_EXT[mime]
  if (!ext) {
    throw new Error("[supabase-storage] Unsupported firm logo MIME type")
  }

  const supabase = getSupabaseAdmin()
  const objectPath = `${userId}/${randomUUID()}.${ext}`

  const { error } = await supabase.storage
    .from(FIRM_LOGO_BUCKET)
    .upload(objectPath, Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength), {
      contentType: mime,
      upsert: false,
      cacheControl: "31536000",
    })

  if (error) {
    throw new Error("[supabase-storage] Firm logo upload failed")
  }

  const {
    data: { publicUrl },
  } = supabase.storage.from(FIRM_LOGO_BUCKET).getPublicUrl(objectPath)

  if (!isAllowedFirmLogoUrl(publicUrl)) {
    // Clean up best-effort if the generated URL does not match our own-storage allowlist.
    await deleteFirmLogoObject(objectPath)
    throw new Error("[supabase-storage] Generated firm logo URL failed allowlist")
  }

  return { objectPath, publicUrl }
}

/**
 * Best-effort deletion of a single newly uploaded unreferenced object key (used ONLY when
 * the subsequent DB write fails). Never throws; logs booleans/counts only.
 */
export async function deleteFirmLogoObject(objectPath: string): Promise<boolean> {
  if (!isValidFirmLogoObjectPath(objectPath)) return false
  try {
    const supabase = getSupabaseAdmin()
    const { error } = await supabase.storage.from(FIRM_LOGO_BUCKET).remove([objectPath])
    return !error
  } catch {
    return false
  }
}

/**
 * Deletes all stored objects under `{userId}/` in the `firm-logos` bucket (called on `DELETE /api/account`).
 * Logs counts/booleans only; never logs paths, URLs, or user identifiers.
 */
export async function deleteAllFirmLogosForUser(
  userId: string
): Promise<{ deletedCount: number; ok: boolean }> {
  if (!isSafeFirmLogoUserId(userId)) {
    return { deletedCount: 0, ok: false }
  }
  try {
    const supabase = getSupabaseAdmin()
    const bucket = supabase.storage.from(FIRM_LOGO_BUCKET)
    let deletedCount = 0
    const batchSize = 100

    for (let page = 0; page < 100; page++) {
      const { data: items, error: listError } = await bucket.list(userId, {
        limit: batchSize,
        offset: 0,
      })
      if (listError) {
        return { deletedCount, ok: false }
      }
      if (!items || items.length === 0) {
        break
      }

      const paths: string[] = []
      for (const item of items) {
        if (!item?.name) continue
        const candidate = `${userId}/${item.name}`
        if (isValidFirmLogoObjectPath(candidate)) {
          paths.push(candidate)
        }
      }

      if (paths.length === 0) {
        break
      }

      const { error: removeError } = await bucket.remove(paths)
      if (removeError) {
        return { deletedCount, ok: false }
      }
      deletedCount += paths.length
      if (items.length < batchSize) {
        break
      }
    }

    return { deletedCount, ok: true }
  } catch {
    return { deletedCount: 0, ok: false }
  }
}
// CARD4-FIRM-LOGO END
