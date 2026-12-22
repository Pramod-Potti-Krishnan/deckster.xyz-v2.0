import type { NextRequest } from 'next/server'
import { HUMAN_CALL_CAPABILITY, humanCallOn, isHumanCallId } from '@/lib/studio-human-call'
import { isApprovedAvatarUatSession } from '@/lib/server/avatar-pilot-access'
import {
  canAccessHumanCall, HUMAN_CALL_PRIVATE_HEADERS, humanCallAssetsReady, humanCallMissing,
  readHumanCallAsset, readHumanCallCatalog,
} from '@/lib/server/human-call-assets'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

export async function GET(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  if (!await canAccessHumanCall(request)) return humanCallMissing()
  const { path } = await context.params
  return path.length === 1 && path[0] === 'catalog.json' ? readHumanCallCatalog() : readHumanCallAsset(path)
}

export async function HEAD(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  const { path } = await context.params
  if (path.length !== 4 || !isHumanCallId(path[0]) || path[1] !== 'motion' ||
      path[2] !== 'behavior' || path[3] !== 'rest.webp' || !await isApprovedAvatarUatSession(request)) {
    return humanCallMissing()
  }
  const enabled = humanCallOn(request.headers.get('host'), process.env)
  if (enabled && !await humanCallAssetsReady()) return humanCallMissing()
  return new Response(null, {
    status: 204,
    headers: { ...HUMAN_CALL_PRIVATE_HEADERS, [HUMAN_CALL_CAPABILITY]: enabled ? 'enabled' : 'disabled' },
  })
}
