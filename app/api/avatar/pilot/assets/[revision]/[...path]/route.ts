import type { NextRequest } from 'next/server'
import { canAccessAvatarPilot } from '@/lib/server/avatar-pilot-access'
import { pilotAssetMissing, readPilotAsset } from '@/lib/server/avatar-pilot-assets'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

export async function GET(request: NextRequest, context: { params: Promise<{ revision: string; path: string[] }> }) {
  if (!await canAccessAvatarPilot(request)) return pilotAssetMissing()
  const { revision, path } = await context.params
  return readPilotAsset(revision, path)
}
