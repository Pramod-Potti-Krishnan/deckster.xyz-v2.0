import type { Metadata } from 'next'
import { headers } from 'next/headers'
import { notFound } from 'next/navigation'
import { NextRequest } from 'next/server'
import { StockAvatarPilot } from '@/components/builder/voice-call/stock-avatar-pilot'
import { PILOT_HOST, PILOT_PAGE } from '@/lib/avatar-pilot'
import { canAccessAvatarPilot } from '@/lib/server/avatar-pilot-access'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = {
  title: 'Avatar pilot',
  robots: { index: false, follow: false },
}

export default async function AvatarPilotPage() {
  const request = new NextRequest(`https://${PILOT_HOST}${PILOT_PAGE}`, { headers: new Headers(await headers()) })
  if (!await canAccessAvatarPilot(request)) notFound()
  return <StockAvatarPilot recording={null} />
}
