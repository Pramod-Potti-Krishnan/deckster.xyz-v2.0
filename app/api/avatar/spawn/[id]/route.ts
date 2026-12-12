// AV-B3 (Studio W5 Step B): GET / DELETE /api/avatar/spawn/[id] — server-to-server proxy to W4 /v1/spawns/{id}.
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth-options'
import { handleDeleteSpawn, handleGetSpawn, handleMethodNotAllowed } from '@/lib/server/avatar-spawn-proxy'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

type Context = { params: Promise<{ id: string }> }

async function resolveSessionUserId(): Promise<string | null> {
  const session = await getServerSession(authOptions)
  const user = session?.user as { id?: unknown } | undefined
  return typeof user?.id === 'string' && user.id ? user.id : null
}

export async function GET(request: Request, context: Context) {
  const { id } = await context.params
  return handleGetSpawn(request, id, {
    env: process.env,
    userId: resolveSessionUserId,
    fetch: globalThis.fetch,
  })
}

export async function DELETE(request: Request, context: Context) {
  const { id } = await context.params
  return handleDeleteSpawn(request, id, {
    env: process.env,
    userId: resolveSessionUserId,
    fetch: globalThis.fetch,
  })
}

export async function HEAD() { return handleMethodNotAllowed(process.env) }
export async function POST() { return handleMethodNotAllowed(process.env) }
export async function PUT() { return handleMethodNotAllowed(process.env) }
export async function PATCH() { return handleMethodNotAllowed(process.env) }
export async function OPTIONS() { return handleMethodNotAllowed(process.env) }
