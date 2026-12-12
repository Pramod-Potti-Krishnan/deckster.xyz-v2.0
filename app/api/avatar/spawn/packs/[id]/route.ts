import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth-options'
import { registryFromEnv } from '@/lib/server/avatar-pack-access'
import { handleDeleteGeneratedPack, refuse } from '@/lib/server/avatar-spawn-proxy'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

type Context = { params: Promise<{ id: string }> }

export async function DELETE(request: Request, context: Context) {
  const { id } = await context.params
  return handleDeleteGeneratedPack(request, id, {
    env: process.env,
    userId: async () => {
      const session = await getServerSession(authOptions)
      return session?.user?.id ?? null
    },
    fetch: globalThis.fetch,
    isRegistered: packId => registryFromEnv(process.env).some(entry => entry.id === packId),
  })
}

export const GET = refuse
export const HEAD = refuse
export const POST = refuse
export const PUT = refuse
export const PATCH = refuse
export const OPTIONS = refuse
