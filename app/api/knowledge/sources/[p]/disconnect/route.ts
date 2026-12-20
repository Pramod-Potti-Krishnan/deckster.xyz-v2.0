import type { NextRequest } from 'next/server'
import { handleDisconnect } from '@/lib/knowledge-live-server'

export const dynamic = 'force-dynamic'
type Ctx = { params: Promise<{ p: string }> }
export const POST = async (req: NextRequest, ctx: Ctx) => handleDisconnect((await ctx.params).p, req)
