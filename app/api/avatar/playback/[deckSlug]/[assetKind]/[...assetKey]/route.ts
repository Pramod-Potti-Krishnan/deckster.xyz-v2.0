// COMP-3 (CA2-231; CHIEF-UX Gold v3: AV-G6.11): Thin fail-closed playback-only route
// GET /api/avatar/playback/[deckSlug]/[assetKind]/[...assetKey].
// Every method delegates to handleAvatarPlayback so disabled or unsupported requests return
// the exact uniform 404 {"error":"Not found"} with Cache-Control: private, no-store.

import {
  handleAvatarPlayback,
  resolvePlaybackGrantFromEnv,
} from '@/lib/server/avatar-playback-access'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

type Context = {
  params: Promise<{ deckSlug: string; assetKind: string; assetKey: string[] }>
}

async function respond(request: Request, context: Context): Promise<Response> {
  const { deckSlug, assetKind, assetKey } = await context.params
  return handleAvatarPlayback(
    request,
    { deckSlug, assetKind, assetKey },
    {
      env: process.env,
      resolveDeckGrant: async (slug) => {
        if (process.env.NEXT_PUBLIC_STUDIO_COMP4_HELPER_QA_ENABLED !== 'true') {
          return resolvePlaybackGrantFromEnv(process.env, slug)
        }
        const { cookies } = await import('next/headers')
        const { resolvePublishedPortraitGrant } = await import('@/lib/server/published-companion')
        return resolvePublishedPortraitGrant(slug, await cookies())
      },
    },
  )
}

export async function GET(request: Request, context: Context) {
  return respond(request, context)
}

export async function HEAD(request: Request, context: Context) {
  return respond(request, context)
}

export async function POST(request: Request, context: Context) {
  return respond(request, context)
}

export async function PUT(request: Request, context: Context) {
  return respond(request, context)
}

export async function PATCH(request: Request, context: Context) {
  return respond(request, context)
}

export async function DELETE(request: Request, context: Context) {
  return respond(request, context)
}

export async function OPTIONS(request: Request, context: Context) {
  return respond(request, context)
}
