import type { NextRequest } from 'next/server'
import { handleSources } from '@/lib/knowledge-live-server'

export const dynamic = 'force-dynamic'
export const GET = (req: NextRequest) => handleSources(req)
