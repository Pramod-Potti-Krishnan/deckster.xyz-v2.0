import { handleScope } from '@/lib/knowledge-live-server'

export const dynamic = 'force-dynamic'
type Ctx = { params: Promise<{ p: string }> }
export const PUT = async (req: Request, ctx: Ctx) => handleScope((await ctx.params).p, req)
