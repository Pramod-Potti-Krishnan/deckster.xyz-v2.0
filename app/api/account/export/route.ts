import { NextResponse } from "next/server"
import { getServerSession } from "next-auth"
import { authOptions } from "@/lib/auth-options"
import { prisma } from "@/lib/prisma"
import { isFirmLogoUploadServerEnabled } from "@/lib/firm-logo" // CARD4-FIRM-LOGO
import { getUserFirmLogoUrl } from "@/lib/firm-logo-db" // CARD4-FIRM-LOGO
import {
  ACCOUNT_EXPORT_SESSION_SELECT,
  isStudioAccountGuardsEnabled,
  sanitizeAccountExportSessions,
} from "@/lib/studio-account-guards"
import { attachmentsFromPayload } from "@/lib/user-message-attachments"

/**
 * GET /api/account/export
 * Returns a downloadable JSON bundle of the signed-in user's own data:
 * profile, chat sessions + messages, uploaded-file metadata, and billing
 * summaries. No tokens or secrets are included.
 */
export async function GET() {
  try {
    const session = await getServerSession(authOptions)

    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const userId = session.user.id
    const accountGuardsEnabled = isStudioAccountGuardsEnabled()

    const [user, chatSessions, uploadedFiles, subscriptions, payments] =
      await Promise.all([
        prisma.user.findUnique({
          where: { id: userId },
          select: {
            id: true,
            name: true,
            email: true,
            image: true,
            tier: true,
            createdAt: true,
            updatedAt: true,
          },
        }),
        accountGuardsEnabled
          ? prisma.chatSession.findMany({
              where: { userId },
              orderBy: { createdAt: "desc" },
              select: ACCOUNT_EXPORT_SESSION_SELECT,
            })
          : prisma.chatSession.findMany({
              where: { userId },
              orderBy: { createdAt: "desc" },
              include: {
                messages: {
                  orderBy: { timestamp: "asc" },
                  select: {
                    id: true,
                    messageType: true,
                    timestamp: true,
                    userText: true,
                    payload: true,
                  },
                },
              },
            }),
        prisma.uploadedFile.findMany({
          where: { userId },
          select: {
            id: true,
            fileName: true,
            fileSize: true,
            fileType: true,
            uploadStatus: true,
            uploadedAt: true,
          },
        }),
        prisma.subscription.findMany({
          where: { userId },
          select: {
            status: true,
            tier: true,
            billingCycle: true,
            currentPeriodStart: true,
            currentPeriodEnd: true,
            cancelAtPeriodEnd: true,
            createdAt: true,
          },
        }),
        prisma.payment.findMany({
          where: { userId },
          orderBy: { createdAt: "desc" },
          select: {
            amount: true,
            currency: true,
            status: true,
            invoiceUrl: true,
            createdAt: true,
          },
        }),
      ])

    const firmLogoUrl = isFirmLogoUploadServerEnabled() ? await getUserFirmLogoUrl(userId) : undefined // CARD4-FIRM-LOGO

    const bundle = {
      exportedAt: new Date().toISOString(),
      profile: user && firmLogoUrl !== undefined ? { ...user, firmLogoUrl } : user, // CARD4-FIRM-LOGO
      presentations: accountGuardsEnabled
        ? sanitizeAccountExportSessions(chatSessions, {
            extractAttachmentNames: (payload) => attachmentsFromPayload(payload).map((att) => att.name),
          })
        : chatSessions,
      uploadedFiles,
      billing: { subscriptions, payments },
    }

    const date = new Date().toISOString().slice(0, 10)
    return new NextResponse(JSON.stringify(bundle, null, 2), {
      status: 200,
      headers: {
        "Content-Type": "application/json",
        "Content-Disposition": `attachment; filename="deckster-export-${date}.json"`,
        ...(accountGuardsEnabled ? { "Cache-Control": "private, no-store" } : {}),
      },
    })
  } catch (error) {
    console.error("[api/account/export] GET error:", error)
    return NextResponse.json({ error: "Failed to export data" }, { status: 500 })
  }
}
