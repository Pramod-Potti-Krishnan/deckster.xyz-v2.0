import type { NextRequest } from 'next/server'
import { handleCallback } from '@/lib/knowledge-live-server'

export const dynamic = 'force-dynamic'
type Ctx = { params: Promise<{ p: string }> }
export const GET = async (req: NextRequest, ctx: Ctx) => handleCallback((await ctx.params).p, req)
