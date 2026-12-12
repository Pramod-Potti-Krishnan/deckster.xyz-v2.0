// AV-B3 (Studio W5 Step B): POST /api/avatar/spawn — server-to-server proxy to W4 POST /v1/spawns.
// Thin route handler delegating all flag, session, allow-list, consent, and upstream rules to lib/server/avatar-spawn-proxy.ts.
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth-options'
import { handleCreateSpawn, handleMethodNotAllowed } from '@/lib/server/avatar-spawn-proxy'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

async function resolveSessionUserId(): Promise<string | null> {
  const session = await getServerSession(authOptions)
  const user = session?.user as { id?: unknown } | undefined
  return typeof user?.id === 'string' && user.id ? user.id : null
}

export async function POST(request: Request) {
  return handleCreateSpawn(request, {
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
