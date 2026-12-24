import type { NextRequest } from 'next/server'
import { canAccessReviewedCall, isApprovedAvatarUatSession } from '@/lib/server/avatar-pilot-access'
import { reviewedCallsEnabled } from '@/lib/avatar-pilot'
import { mayaCallMissing, readMayaCallAsset } from '@/lib/server/maya-call-assets'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

export async function GET(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  if (process.env.STUDIO_AVATAR_UAT_MAYA_CALL_ENABLED !== 'true' || !await canAccessReviewedCall(request)) {
    return mayaCallMissing()
  }
  const { path } = await context.params
  return readMayaCallAsset(path)
}

/** Distinguish an intentional switch-off from an artwork or session failure. */
export async function HEAD(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  const { path } = await context.params
  if (path.length !== 2 || path[0] !== 'motion' || path[1] !== 'rest.webp' || !await isApprovedAvatarUatSession(request)) {
    return mayaCallMissing()
  }
  const enabled = process.env.STUDIO_AVATAR_UAT_MAYA_CALL_ENABLED === 'true' &&
    reviewedCallsEnabled(request.headers.get('host'), process.env)
  return new Response(null, {
    status: 204,
    headers: { 'X-Studio-Maya-Call': enabled ? 'enabled' : 'disabled', 'Cache-Control': 'private, no-store', Vary: 'Cookie, Authorization' },
  })
}
