import { NextResponse } from "next/server"
import { getServerSession } from "next-auth"
import { authOptions } from "@/lib/auth-options"
import { requireApprovedUser } from "@/lib/api-hardening"
import {
  FIRM_LOGO_MAX_BYTES,
  isAllowedFirmLogoUrl,
  isFirmLogoUploadServerEnabled,
  isSafeFirmLogoUserId,
  validateFirmLogoUpload,
} from "@/lib/firm-logo"
import {
  getUserFirmLogoUrl,
  setUserFirmLogoUrl,
  takeFirmLogoUploadSlot,
} from "@/lib/firm-logo-db"
import { deleteFirmLogoObject, uploadFirmLogo } from "@/lib/supabase-storage"

export const dynamic = "force-dynamic"

const NO_STORE = { "Cache-Control": "no-store" }

function notFoundWhenDisabled(): NextResponse | null {
  if (!isFirmLogoUploadServerEnabled()) {
    return NextResponse.json({ error: "Not found" }, { status: 404, headers: NO_STORE })
  }
  return null
}

/**
 * GET /api/profile/firm-logo
 * Flag-gated (404 when STUDIO_FIRM_LOGO_UPLOAD_ENABLED !== "true").
 * Returns `{ firmLogoUrl }` for the authenticated user.
 */
export async function GET() {
  const disabled = notFoundWhenDisabled()
  if (disabled) return disabled

  try {
    const session = await getServerSession(authOptions)
    const userId = session?.user?.id
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE })
    }
    if (!isSafeFirmLogoUserId(userId)) {
      return NextResponse.json({ error: "Invalid user account identifier" }, { status: 400, headers: NO_STORE })
    }

    const stored = await getUserFirmLogoUrl(userId)
    const firmLogoUrl = stored && isAllowedFirmLogoUrl(stored) ? stored : null
    return NextResponse.json({ firmLogoUrl }, { status: 200, headers: NO_STORE })
  } catch {
    console.error("[api/profile/firm-logo] GET failed")
    return NextResponse.json(
      { error: "Failed to read firm logo" },
      { status: 500, headers: NO_STORE }
    )
  }
}

/**
 * POST /api/profile/firm-logo
 * Flag-gated (404 when STUDIO_FIRM_LOGO_UPLOAD_ENABLED !== "true").
 * Uploads a validated PNG/JPEG (<= 2 MiB, <= 2048x2048) to `firm-logos/{userId}/{uuid}.{png|jpg}`,
 * updates `auth_users.firm_logo_url`, and retains prior objects so existing decks keep rendering.
 */
export async function POST(req: Request) {
  const disabled = notFoundWhenDisabled()
  if (disabled) return disabled

  try {
    const session = await getServerSession(authOptions)
    const userId = session?.user?.id
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE })
    }

    const notApproved = await requireApprovedUser()
    if (notApproved) return notApproved

    if (!isSafeFirmLogoUserId(userId)) {
      return NextResponse.json({ error: "Invalid user account identifier" }, { status: 400, headers: NO_STORE })
    }

    const slot = await takeFirmLogoUploadSlot(userId)
    if (slot === "cap") {
      return NextResponse.json(
        { error: "Daily firm logo upload limit reached. Try again tomorrow." },
        { status: 429, headers: NO_STORE }
      )
    }
    if (slot === "unavailable") {
      return NextResponse.json(
        { error: "Upload rate limit service unavailable. Please try again." },
        { status: 503, headers: NO_STORE }
      )
    }

    let formData: FormData
    try {
      formData = await req.formData()
    } catch {
      return NextResponse.json(
        { error: "Invalid multipart form data" },
        { status: 400, headers: NO_STORE }
      )
    }

    const file = formData.get("file")
    if (!file || typeof file === "string" || typeof file.arrayBuffer !== "function") {
      return NextResponse.json(
        { error: "No logo file provided" },
        { status: 400, headers: NO_STORE }
      )
    }

    if (typeof file.size === "number" && file.size > FIRM_LOGO_MAX_BYTES) {
      return NextResponse.json(
        { error: "Logo file exceeds the 2 MB limit.", code: "too_large" },
        { status: 413, headers: NO_STORE }
      )
    }

    const bytes = new Uint8Array(await file.arrayBuffer())
    const validation = validateFirmLogoUpload(bytes, file.type)
    if (!validation.ok) {
      return NextResponse.json(
        { error: validation.error, code: validation.code },
        { status: validation.status, headers: NO_STORE }
      )
    }

    const { objectPath, publicUrl } = await uploadFirmLogo(userId, bytes, validation.mime)

    try {
      await setUserFirmLogoUrl(userId, publicUrl)
    } catch {
      // Best-effort cleanup of ONLY the newly uploaded unreferenced object key.
      const cleaned = await deleteFirmLogoObject(objectPath)
      console.error("[api/profile/firm-logo] DB write failed", { cleaned })
      return NextResponse.json(
        { error: "Failed to save firm logo" },
        { status: 500, headers: NO_STORE }
      )
    }

    return NextResponse.json({ firmLogoUrl: publicUrl }, { status: 200, headers: NO_STORE })
  } catch {
    console.error("[api/profile/firm-logo] POST failed")
    return NextResponse.json(
      { error: "Failed to upload firm logo" },
      { status: 500, headers: NO_STORE }
    )
  }
}

/**
 * DELETE /api/profile/firm-logo
 * Flag-gated (404 when STUDIO_FIRM_LOGO_UPLOAD_ENABLED !== "true").
 * Clears `auth_users.firm_logo_url = NULL` while retaining prior storage objects in v1
 * so previously published decks keep rendering.
 */
export async function DELETE() {
  const disabled = notFoundWhenDisabled()
  if (disabled) return disabled

  try {
    const session = await getServerSession(authOptions)
    const userId = session?.user?.id
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE })
    }
    if (!isSafeFirmLogoUserId(userId)) {
      return NextResponse.json({ error: "Invalid user account identifier" }, { status: 400, headers: NO_STORE })
    }

    await setUserFirmLogoUrl(userId, null)
    return NextResponse.json({ firmLogoUrl: null }, { status: 200, headers: NO_STORE })
  } catch {
    console.error("[api/profile/firm-logo] DELETE failed")
    return NextResponse.json(
      { error: "Failed to remove firm logo" },
      { status: 500, headers: NO_STORE }
    )
  }
}
