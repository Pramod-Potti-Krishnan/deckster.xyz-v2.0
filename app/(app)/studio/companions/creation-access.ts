import { getServerSession } from 'next-auth'
import { connection } from 'next/server'
import { authOptions } from '@/lib/auth-options'
import {
  parseAllowedUsers,
  SPAWN_ALLOWED_USERS_VAR,
  studioAvatarSpawnLiveServerOn,
} from '@/lib/server/avatar-spawn-proxy'
import { studioAvatarSpawnLiveOn } from '@/lib/studio-avatar-spawn'

export async function hasAvatarCreationAccess(): Promise<boolean> {
  if (!studioAvatarSpawnLiveOn(process.env)) return false

  // Live configuration and its decision belong to the current request.
  await connection()
  if (!studioAvatarSpawnLiveServerOn(process.env)) return false

  const allowed = parseAllowedUsers(process.env[SPAWN_ALLOWED_USERS_VAR])
  if (allowed.size !== 1) return false

  try {
    const session = await getServerSession(authOptions)
    const id = session?.user?.id
    return typeof id === 'string' && allowed.has(id)
  } catch {
    return false
  }
}
