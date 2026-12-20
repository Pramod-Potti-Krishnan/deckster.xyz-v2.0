import { handleUsage } from '@/lib/knowledge-live-server'

export const dynamic = 'force-dynamic'
export const GET = (req: Request) => handleUsage(req)
