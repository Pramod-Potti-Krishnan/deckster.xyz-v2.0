import { handleSettings } from '@/lib/knowledge-live-server'

export const dynamic = 'force-dynamic'
export const PUT = (req: Request) => handleSettings(req)
