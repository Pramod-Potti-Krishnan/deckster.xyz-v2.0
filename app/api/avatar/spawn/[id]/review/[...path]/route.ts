import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth-options'
import { handleReadSpawnReview, handleMethodNotAllowed } from '@/lib/server/avatar-spawn-proxy'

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

export async function GET(request: Request, context: { params: Promise<{ id: string; path: string[] }> }) {
  const { id, path } = await context.params
  return handleReadSpawnReview(request, id, path, dependencies())
}
export async function HEAD() { return handleMethodNotAllowed(process.env) }
export async function POST() { return handleMethodNotAllowed(process.env) }
export async function PUT() { return handleMethodNotAllowed(process.env) }
export async function PATCH() { return handleMethodNotAllowed(process.env) }
export async function DELETE() { return handleMethodNotAllowed(process.env) }
export async function OPTIONS() { return handleMethodNotAllowed(process.env) }
