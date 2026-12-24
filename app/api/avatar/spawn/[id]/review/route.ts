import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth-options'
import { handleDecideSpawnReview, handleMethodNotAllowed } from '@/lib/server/avatar-spawn-proxy'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const dependencies = () => ({
  env: process.env,
  fetch: globalThis.fetch,
  userId: async () => {
    const session = await getServerSession(authOptions)
    const id = (session?.user as { id?: unknown } | undefined)?.id
    return typeof id === 'string' ? id : null
  },
})

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params
  return handleDecideSpawnReview(request, id, dependencies())
}
export async function GET() { return handleMethodNotAllowed(process.env) }
export async function HEAD() { return handleMethodNotAllowed(process.env) }
export async function PUT() { return handleMethodNotAllowed(process.env) }
export async function PATCH() { return handleMethodNotAllowed(process.env) }
export async function DELETE() { return handleMethodNotAllowed(process.env) }
export async function OPTIONS() { return handleMethodNotAllowed(process.env) }
