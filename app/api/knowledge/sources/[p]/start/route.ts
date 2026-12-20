import { handleStart } from '@/lib/knowledge-live-server'

export const dynamic = 'force-dynamic'
type Ctx = { params: Promise<{ p: string }> }
export const POST = async (_req: Request, ctx: Ctx) => handleStart((await ctx.params).p)
