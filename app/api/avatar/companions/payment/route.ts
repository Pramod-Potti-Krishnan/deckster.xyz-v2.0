import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth-options'
import {
  handleCompanionPaymentGet,
  handleCompanionPaymentPost,
} from '@/lib/server/companion-generation-payment-store'

const NO_STORE = { 'Cache-Control': 'no-store' }

async function currentUserId(): Promise<string | null> {
  const session = await getServerSession(authOptions)
  return session?.user?.id ?? null
}

export async function GET() {
  const outcome = await handleCompanionPaymentGet({
    env: process.env,
    getUserId: currentUserId,
  })
  return NextResponse.json(outcome.body, { status: outcome.status, headers: NO_STORE })
}

export async function POST(req: NextRequest) {
  let rawBody: unknown = null
  try {
    rawBody = await req.json()
  } catch {
    rawBody = null
  }
  const outcome = await handleCompanionPaymentPost(rawBody, {
    env: process.env,
    getUserId: currentUserId,
    originUrl: req.nextUrl?.origin,
  })
  return NextResponse.json(outcome.body, { status: outcome.status, headers: NO_STORE })
}
