// AV-B3 (Studio W5 Step B): POST /api/avatar/spawn/[id]/cancel — server-to-server proxy to W4 POST /v1/spawns/{id}/cancel.
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth-options'
import { handleCancelSpawn, handleMethodNotAllowed } from '@/lib/server/avatar-spawn-proxy'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

type Context = { params: Promise<{ id: string }> }

async function resolveSessionUserId(): Promise<string | null> {
  const session = await getServerSession(authOptions)
  const user = session?.user as { id?: unknown } | undefined
  return typeof user?.id === 'string' && user.id ? user.id : null
}

export async function POST(request: Request, context: Context) {
  const { id } = await context.params
  return handleCancelSpawn(request, id, {
    env: process.env,
    userId: resolveSessionUserId,
    fetch: globalThis.fetch,
  })
}

export async function GET() { return handleMethodNotAllowed(process.env) }
export async function HEAD() { return handleMethodNotAllowed(process.env) }
export async function PUT() { return handleMethodNotAllowed(process.env) }
export async function PATCH() { return handleMethodNotAllowed(process.env) }
export async function DELETE() { return handleMethodNotAllowed(process.env) }
export async function OPTIONS() { return handleMethodNotAllowed(process.env) }
