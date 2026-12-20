import type { NextRequest } from 'next/server'
import { handleFolders } from '@/lib/knowledge-live-server'

export const dynamic = 'force-dynamic'
type Ctx = { params: Promise<{ p: string }> }
export const GET = async (req: NextRequest, ctx: Ctx) => handleFolders((await ctx.params).p, req)
