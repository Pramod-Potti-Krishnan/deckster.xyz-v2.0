import { NextResponse } from "next/server"
import { getServerSession } from "next-auth"
import { authOptions } from "@/lib/auth-options"

const ACCOUNT_DELETION_SUPPORT_EMAIL = "support@deckster.xyz"
const ACCOUNT_DELETION_CONTACT_HREF =
  "mailto:support@deckster.xyz?subject=Account%20deletion%20request"
const ACCOUNT_DELETION_HELP_HREF = "/help"

/**
 * DELETE /api/account
 * Self-service partial account deletion is held because external records
 * (decks, media, uploads, connections, and entitlements) cannot yet be
 * reconciled automatically. Authenticated requests receive HTTP 409 before
 * any side effects and are directed to verified support on the Help page.
 *
 * Manual support erasure procedure for each authorized request:
 *  - Verify account owner identity before taking action.
 *  - Retain the ownership map until access, published links, decks, media,
 *    uploads, connections, and entitlements have been reconciled.
 *  - Record failures and withhold deletion confirmation until every store is
 *    verified reconciled.
 */
export async function DELETE() {
  try {
    const session = await getServerSession(authOptions)

    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    return NextResponse.json(
      {
        error:
          "Self-service account deletion is paused while support handles full account removal. To request account deletion, email support@deckster.xyz or visit Help (/help) so our team can verify your identity and remove all account data.",
        code: "ACCOUNT_DELETION_REQUEST_REQUIRED",
        action: "Request account deletion",
        supportEmail: ACCOUNT_DELETION_SUPPORT_EMAIL,
        contactHref: ACCOUNT_DELETION_CONTACT_HREF,
        helpHref: ACCOUNT_DELETION_HELP_HREF,
      },
      { status: 409 }
    )
  } catch (error) {
    console.error("[api/account] DELETE error:", error)
    return NextResponse.json(
      { error: "Failed to process account deletion request" },
      { status: 500 }
    )
  }
}
