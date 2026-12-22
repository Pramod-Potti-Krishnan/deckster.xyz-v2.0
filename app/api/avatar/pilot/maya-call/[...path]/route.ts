import type { NextRequest } from 'next/server'
import { canAccessAvatarPilot } from '@/lib/server/avatar-pilot-access'
import { mayaCallMissing, readMayaCallAsset } from '@/lib/server/maya-call-assets'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

export async function GET(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  if (process.env.STUDIO_AVATAR_UAT_MAYA_CALL_ENABLED !== 'true' || !await canAccessAvatarPilot(request)) {
    return mayaCallMissing()
  }
  const { path } = await context.params
  return readMayaCallAsset(path)
}
