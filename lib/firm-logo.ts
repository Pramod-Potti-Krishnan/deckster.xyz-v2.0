import { sniffBrandImageMime } from "@/lib/studio-brand-kit"

// CARD 4C + 4D (CA-364 / CA-365 / CA-366 / CA-367): Firm logo upload validation & own-storage URL allowlist.
// Pure isomorphic module: zero session, DB, storage, or network I/O.

export const STUDIO_FIRM_LOGO_SERVER_FLAG = "STUDIO_FIRM_LOGO_UPLOAD_ENABLED"
export const STUDIO_FIRM_LOGO_CLIENT_FLAG = "NEXT_PUBLIC_STUDIO_FIRM_LOGO_UPLOAD_ENABLED"

export const FIRM_LOGO_BUCKET = "firm-logos"
export const FIRM_LOGO_PUBLIC_PATH_PREFIX = `/storage/v1/object/public/${FIRM_LOGO_BUCKET}/`
export const FIRM_LOGO_MAX_BYTES = 2_097_152 // 2 MiB
export const FIRM_LOGO_MAX_URL_CHARS = 2048
export const FIRM_LOGO_MIN_DIMENSION = 1
export const FIRM_LOGO_MAX_DIMENSION = 2048
export const FIRM_LOGO_RATE_BUCKET = "firm_logo_upload"
export const FIRM_LOGO_DAILY_CAP = 20

export const FIRM_LOGO_ALLOWED_MIMES = ["image/png", "image/jpeg"] as const
export type FirmLogoMime = (typeof FIRM_LOGO_ALLOWED_MIMES)[number]

/** Closed MIME -> file extension map. Never split Content-Type or trust client filenames. */
export const FIRM_LOGO_MIME_TO_EXT: Readonly<Record<FirmLogoMime, "png" | "jpg">> = {
  "image/png": "png",
  "image/jpeg": "jpg",
}

/** Verbatim Card 4 removal copy (§4.2). */
export const FIRM_LOGO_REMOVE_COPY =
  "Removes the default logo for new decks; existing decks keep their saved logo."

/** Dispatched on `window` when the profile firm logo is uploaded or removed so mounted hooks refresh. */
export const FIRM_LOGO_CHANGED_EVENT = "deckster:firm-logo-changed"

const SAFE_USER_ID_RE = /^[A-Za-z0-9_-]{1,128}$/
const FIRM_LOGO_OBJECT_PATH_RE =
  /^[A-Za-z0-9_-]{1,128}\/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}\.(png|jpg)$/
const CONTROL_OR_WHITESPACE_RE = /[\u0000-\u001f\u007f\s]/
const FORBIDDEN_PATH_TOKENS_RE = /\.\.|%2f|%5c|\\/i

/** Exact "true" server-side gate. Default OFF. */
export function isFirmLogoUploadServerEnabled(
  env: Record<string, string | undefined> | null | undefined = process.env
): boolean {
  return Boolean(env && env.STUDIO_FIRM_LOGO_UPLOAD_ENABLED === "true")
}

/**
 * Exact "true" client-side gate. Default OFF.
 * References process.env.NEXT_PUBLIC_STUDIO_FIRM_LOGO_UPLOAD_ENABLED statically so Next.js can inline it.
 */
export function isFirmLogoUploadClientEnabled(
  env?: Record<string, string | undefined> | null
): boolean {
  if (env !== undefined) {
    return Boolean(env && env.NEXT_PUBLIC_STUDIO_FIRM_LOGO_UPLOAD_ENABLED === "true")
  }
  try {
    return process.env.NEXT_PUBLIC_STUDIO_FIRM_LOGO_UPLOAD_ENABLED === "true"
  } catch {
    return false
  }
}

/** Safe single-segment user id for Supabase object key prefixes (no slashes, dots, or traversal). */
export function isSafeFirmLogoUserId(userId: unknown): userId is string {
  return typeof userId === "string" && SAFE_USER_ID_RE.test(userId)
}

/** Validates an opaque `{userId}/{uuid}.{png|jpg}` storage object path. */
export function isValidFirmLogoObjectPath(objectPath: unknown): objectPath is string {
  return (
    typeof objectPath === "string" &&
    !FORBIDDEN_PATH_TOKENS_RE.test(objectPath) &&
    FIRM_LOGO_OBJECT_PATH_RE.test(objectPath)
  )
}

/** Normalizes a configured storage origin string to a canonical `https://host[:port]` origin, or null. */
export function normalizeHttpsOrigin(raw: unknown): string | null {
  if (typeof raw !== "string") return null
  const trimmed = raw.trim()
  if (!trimmed || CONTROL_OR_WHITESPACE_RE.test(trimmed)) return null
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol !== "https:" || !parsed.hostname || parsed.username || parsed.password) {
      return null
    }
    return parsed.origin
  } catch {
    return null
  }
}

/**
 * Resolves the configured own-storage origin (`DECKSTER_LOGO_STORAGE_ORIGIN`, falling back to `NEXT_PUBLIC_SUPABASE_URL`).
 * References `process.env.NEXT_PUBLIC_SUPABASE_URL` statically when `env` is omitted so Next.js inlines it in client bundles.
 */
export function resolveFirmLogoStorageOrigin(
  env?: Record<string, string | undefined> | null
): string | null {
  if (env !== undefined) {
    return (
      normalizeHttpsOrigin(env?.DECKSTER_LOGO_STORAGE_ORIGIN) ??
      normalizeHttpsOrigin(env?.NEXT_PUBLIC_SUPABASE_URL)
    )
  }
  try {
    const serverOverride =
      typeof process !== "undefined" ? process.env.DECKSTER_LOGO_STORAGE_ORIGIN : undefined
    const publicSupabase =
      typeof process !== "undefined" ? process.env.NEXT_PUBLIC_SUPABASE_URL : undefined
    return normalizeHttpsOrigin(serverOverride) ?? normalizeHttpsOrigin(publicSupabase)
  } catch {
    return null
  }
}

/**
 * Strict own-storage allowlist for firm logo URLs (Card 4 §2 / §4.4):
 *  - `https://` only
 *  - matches configured storage origin (`DECKSTER_LOGO_STORAGE_ORIGIN` / `NEXT_PUBLIC_SUPABASE_URL`)
 *  - exact path prefix `/storage/v1/object/public/firm-logos/`
 *  - opaque `{userId}/{uuid}.{png|jpg}` object path
 *  - no embedded credentials, no query or fragment, no `..`/`%2f`/`%5c`/`\`, max 2048 chars.
 */
export function isAllowedFirmLogoUrl(
  url: unknown,
  configuredOrigin?: string | null
): boolean {
  if (typeof url !== "string") return false
  if (url.length === 0 || url.length > FIRM_LOGO_MAX_URL_CHARS) return false
  if (CONTROL_OR_WHITESPACE_RE.test(url)) return false
  if (FORBIDDEN_PATH_TOKENS_RE.test(url)) return false
  if (url.includes("?") || url.includes("#")) return false

  const expectedOrigin =
    configuredOrigin !== undefined
      ? normalizeHttpsOrigin(configuredOrigin)
      : resolveFirmLogoStorageOrigin()
  if (!expectedOrigin) return false

  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return false
  }

  if (parsed.protocol !== "https:") return false
  if (parsed.username || parsed.password) return false
  if (parsed.origin !== expectedOrigin) return false
  if (parsed.search !== "" || parsed.hash !== "") return false
  if (!parsed.pathname.startsWith(FIRM_LOGO_PUBLIC_PATH_PREFIX)) return false

  const objectPath = parsed.pathname.slice(FIRM_LOGO_PUBLIC_PATH_PREFIX.length)
  if (!FIRM_LOGO_OBJECT_PATH_RE.test(objectPath)) return false

  // Require canonical exact form (rejects host casing tricks, explicit :443, double slashes, etc.).
  return url === `${expectedOrigin}${FIRM_LOGO_PUBLIC_PATH_PREFIX}${objectPath}`
}

/** Reads width and height from a PNG IHDR chunk, or null if header is missing/corrupt. */
export function parsePngDimensions(bytes: Uint8Array): { width: number; height: number } | null {
  if (bytes.byteLength < 24) return null
  if (
    bytes[0] !== 0x89 ||
    bytes[1] !== 0x50 ||
    bytes[2] !== 0x4e ||
    bytes[3] !== 0x47 ||
    bytes[4] !== 0x0d ||
    bytes[5] !== 0x0a ||
    bytes[6] !== 0x1a ||
    bytes[7] !== 0x0a
  ) {
    return null
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const chunkLen = view.getUint32(8, false)
  // IHDR payload is always exactly 13 bytes.
  if (chunkLen !== 13) return null
  // Chunk type must be "IHDR" (0x49 0x48 0x44 0x52).
  if (bytes[12] !== 0x49 || bytes[13] !== 0x48 || bytes[14] !== 0x44 || bytes[15] !== 0x52) {
    return null
  }
  const width = view.getUint32(16, false)
  const height = view.getUint32(20, false)
  return { width, height }
}

const JPEG_SOF_MARKERS = new Set([
  0xc0, 0xc1, 0xc2, 0xc3,
  0xc5, 0xc6, 0xc7,
  0xc9, 0xca, 0xcb,
  0xcd, 0xce, 0xcf,
])

/** Reads width and height from the first JPEG SOF segment, or null if corrupt/truncated. */
export function parseJpegDimensions(bytes: Uint8Array): { width: number; height: number } | null {
  if (bytes.byteLength < 4) return null
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) return null

  let offset = 2
  while (offset < bytes.byteLength) {
    // Markers begin with one or more 0xFF bytes.
    if (bytes[offset] !== 0xff) return null
    while (offset < bytes.byteLength && bytes[offset] === 0xff) offset++
    if (offset >= bytes.byteLength) return null

    const marker = bytes[offset++]
    // End of image or start of entropy-coded scan before any SOF -> invalid.
    if (marker === 0xd9 || marker === 0xda) return null
    // Standalone markers with no payload length (RST0..RST7, TEM).
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue
    // Stuffed 0x00 byte outside entropy scan is malformed.
    if (marker === 0x00) return null

    if (offset + 2 > bytes.byteLength) return null
    const segmentLength = (bytes[offset] << 8) | bytes[offset + 1]
    if (segmentLength < 2 || offset + segmentLength > bytes.byteLength) return null

    if (JPEG_SOF_MARKERS.has(marker)) {
      // SOF segment layout: [lenHi, lenLo, precision, heightHi, heightLo, widthHi, widthLo, ...]
      if (segmentLength < 7) return null
      const height = (bytes[offset + 3] << 8) | bytes[offset + 4]
      const width = (bytes[offset + 5] << 8) | bytes[offset + 6]
      return { width, height }
    }

    offset += segmentLength
  }

  return null
}

export type FirmLogoValidationErrorCode =
  | "empty"
  | "too_large"
  | "unsupported_type"
  | "mime_mismatch"
  | "corrupt_image"
  | "invalid_dimensions"

export type FirmLogoValidationResult =
  | {
      ok: true
      mime: FirmLogoMime
      ext: "png" | "jpg"
      width: number
      height: number
    }
  | {
      ok: false
      status: 400 | 413
      code: FirmLogoValidationErrorCode
      error: string
    }

/**
 * Full server-side upload validator (Card 4 §4.2):
 *  - `0 < bytes.byteLength <= 2_097_152` (2 MiB)
 *  - `declaredMime` in `{"image/png", "image/jpeg"}`
 *  - magic-byte sniff via `sniffBrandImageMime(bytes)` must match `declaredMime`
 *    (refuses SVG, HTML, XML, WebP, GIF, PDF, spoofed MIME)
 *  - PNG IHDR / JPEG SOF dimension parser requiring `1 <= width <= 2048 && 1 <= height <= 2048`
 *  - closed MIME -> extension map (`image/png -> "png"`, `image/jpeg -> "jpg"`).
 */
export function validateFirmLogoUpload(
  bytes: Uint8Array,
  declaredMime: unknown
): FirmLogoValidationResult {
  if (!(bytes instanceof Uint8Array) || bytes.byteLength === 0) {
    return {
      ok: false,
      status: 400,
      code: "empty",
      error: "Logo file is empty.",
    }
  }

  if (bytes.byteLength > FIRM_LOGO_MAX_BYTES) {
    return {
      ok: false,
      status: 413,
      code: "too_large",
      error: "Logo file exceeds the 2 MB limit.",
    }
  }

  const mime =
    typeof declaredMime === "string"
      ? FIRM_LOGO_ALLOWED_MIMES.find((allowed) => allowed === declaredMime)
      : undefined
  if (!mime) {
    return {
      ok: false,
      status: 400,
      code: "unsupported_type",
      error: "Only PNG and JPEG logos are accepted.",
    }
  }

  const sniffed = sniffBrandImageMime(bytes)
  if (!sniffed || sniffed !== mime) {
    return {
      ok: false,
      status: 400,
      code: "mime_mismatch",
      error: "File contents do not match a valid PNG or JPEG image.",
    }
  }

  const dims =
    sniffed === "image/png" ? parsePngDimensions(bytes) : parseJpegDimensions(bytes)
  if (!dims) {
    return {
      ok: false,
      status: 400,
      code: "corrupt_image",
      error: "Logo image header is corrupted or unreadable.",
    }
  }

  if (
    dims.width < FIRM_LOGO_MIN_DIMENSION ||
    dims.width > FIRM_LOGO_MAX_DIMENSION ||
    dims.height < FIRM_LOGO_MIN_DIMENSION ||
    dims.height > FIRM_LOGO_MAX_DIMENSION
  ) {
    return {
      ok: false,
      status: 400,
      code: "invalid_dimensions",
      error: "Logo dimensions must be between 1×1 and 2048×2048 pixels.",
    }
  }

  return {
    ok: true,
    mime: sniffed,
    ext: FIRM_LOGO_MIME_TO_EXT[sniffed],
    width: dims.width,
    height: dims.height,
  }
}

/** Browser-side pre-check before upload (matches server limits). */
export function checkFirmLogoFile(
  file: { type?: unknown; size?: unknown } | null | undefined
): { ok: true; mime: FirmLogoMime } | { ok: false; error: string } {
  if (!file) return { ok: false, error: "Choose a PNG or JPEG logo." }
  const type = typeof file.type === "string" ? file.type : ""
  const mime = FIRM_LOGO_ALLOWED_MIMES.find((allowed) => allowed === type)
  if (!mime) return { ok: false, error: "Only PNG and JPEG images are accepted." }
  const size = typeof file.size === "number" && Number.isFinite(file.size) ? file.size : -1
  if (size <= 0) return { ok: false, error: "Logo file is empty." }
  if (size > FIRM_LOGO_MAX_BYTES) return { ok: false, error: "Choose a logo smaller than 2 MB." }
  return { ok: true, mime }
}
