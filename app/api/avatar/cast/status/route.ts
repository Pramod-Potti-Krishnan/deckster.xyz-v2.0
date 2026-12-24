import { readCastSettings, stockServiceAvailable } from '@/lib/server/avatar-cast'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

export async function GET() {
  const settings = readCastSettings(process.env)
  return Response.json({ service: await stockServiceAvailable(settings) }, {
    headers: { 'Cache-Control': 'no-store' },
  })
}
