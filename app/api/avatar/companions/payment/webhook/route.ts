import { NextRequest, NextResponse } from 'next/server'
import { handleCompanionPaymentWebhookPost } from '@/lib/server/companion-generation-payment-store'

const NO_STORE = { 'Cache-Control': 'no-store' }

export async function POST(req: NextRequest) {
  const rawBody = await req.text()
  const signature = req.headers.get('stripe-signature')
  const outcome = await handleCompanionPaymentWebhookPost(
    { rawBody, signature },
    { env: process.env },
  )
  return NextResponse.json(outcome.body, { status: outcome.status, headers: NO_STORE })
}
