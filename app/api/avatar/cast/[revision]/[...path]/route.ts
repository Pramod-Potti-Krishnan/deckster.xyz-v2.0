import { readCastSettings, serveStockCast } from '@/lib/server/avatar-cast'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

export async function GET(request: Request, context: { params: Promise<{ revision: string; path: string[] }> }) {
  const { revision, path } = await context.params
  return serveStockCast(request, revision, path, readCastSettings(process.env))
}
