import {sessionGrant} from '@/lib/server/avatar-voice-session'
export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

// Offline completion has no connected grant issuer. Refuse any shipped request,
// including a stray switch-on, until a reviewed server-side issuer is installed.
export async function POST(request: Request) {
  if (process.env.STUDIO_VOICE_REALTIME_ENABLED !== 'true') return sessionGrant(request)
  return new Response(null, {status:503,headers:{'Cache-Control':'private, no-store'}})
}
export const GET = (request:Request) => sessionGrant(request)
export const OPTIONS = GET
export const HEAD = GET
export const PATCH = GET
export const PUT = GET
export const DELETE = GET
