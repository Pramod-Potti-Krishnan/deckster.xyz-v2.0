import { NextRequest, NextResponse } from "next/server"
import { getServerSession } from "next-auth"
import { authOptions } from "@/lib/auth-options"
import { getStripe } from "@/lib/stripe/stripe"
import { getOrCreateStripeCustomer } from "@/lib/stripe/stripe-utils"
import { TOPUP_PACKS } from "@/lib/marketing/homepage-v2-pricing" // BILLING-F4F6
import { PAYMENTS_OPEN_SOON_BODY, PAYMENTS_OPEN_SOON_STATUS, STUDIO_PAYMENTS_OPEN_SOON_ENABLED } from "@/lib/studio-payments-open-soon"

const CREDIT_PACKS = TOPUP_PACKS // BILLING-F4F6: the one pack list, lib/marketing/homepage-v2-pricing.ts

type PackId = (typeof CREDIT_PACKS)[number]["id"]

const PACK_MAP = new Map(CREDIT_PACKS.map((p) => [p.id, p]))

export async function POST(req: NextRequest) {
  // NEXT_PUBLIC_STUDIO_PAYMENTS_OPEN_SOON (default off): no payment can start. Refused before the session, the Stripe customer or Stripe is touched, so a stale page cannot open a checkout.
  if (STUDIO_PAYMENTS_OPEN_SOON_ENABLED || process.env.NEXT_PUBLIC_STUDIO_INVITE_ONLY_ACCESS_ENABLED === "true") return NextResponse.json({ ...PAYMENTS_OPEN_SOON_BODY }, { status: PAYMENTS_OPEN_SOON_STATUS, headers: { "Cache-Control": "no-store" } })
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.email) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const { packId } = await req.json()

    const pack = PACK_MAP.get(packId as PackId)
    if (!pack) {
      return NextResponse.json(
        { error: "Invalid credit pack", validPacks: CREDIT_PACKS.map((p) => p.id) },
        { status: 400 },
      )
    }

    const customerId = await getOrCreateStripeCustomer(
      session.user.id,
      session.user.email,
      session.user.name,
    )

    const baseUrl = process.env.NEXT_PUBLIC_APP_URL || process.env.NEXTAUTH_URL

    const checkoutSession = await getStripe().checkout.sessions.create({
      customer: customerId,
      mode: "payment",
      payment_method_types: ["card"],
      line_items: [
        {
          price_data: {
            currency: "usd",
            product_data: {
              name: `Deckster Credit Top-up — ${pack.label}`,
              description: `${pack.label} in credits for AI presentation generation`,
            },
            unit_amount: pack.amountCents,
          },
          quantity: 1,
        },
      ],
      metadata: {
        kind: "wallet_topup",
        userId: session.user.id,
        packId: pack.id,
        amountCents: String(pack.amountCents),
      },
      success_url: `${baseUrl}/billing?topup=success&amount=${pack.amountCents}`,
      cancel_url: `${baseUrl}/billing?topup=canceled`,
    })

    return NextResponse.json({ sessionId: checkoutSession.id, url: checkoutSession.url })
  } catch (error) {
    console.error("[api/stripe/create-topup-session] Error:", error)
    return NextResponse.json({ error: "Failed to create checkout session" }, { status: 500 })
  }
}
