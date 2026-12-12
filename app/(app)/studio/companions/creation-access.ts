import { getServerSession } from 'next-auth'
import { connection } from 'next/server'
import { authOptions } from '@/lib/auth-options'
import {
  parseAllowedUsers,
  SPAWN_ALLOWED_USERS_VAR,
  studioAvatarSpawnLiveServerOn,
} from '@/lib/server/avatar-spawn-proxy'
import { studioAvatarSpawnLiveOn } from '@/lib/studio-avatar-spawn'

export async function avatarCreationOwner(): Promise<string | null> {
  if (!studioAvatarSpawnLiveOn(process.env)) return null

  // Live configuration and its decision belong to the current request.
  await connection()
  if (!studioAvatarSpawnLiveServerOn(process.env)) return null

  const allowed = parseAllowedUsers(process.env[SPAWN_ALLOWED_USERS_VAR])
  if (allowed.size !== 1) return null

  try {
    const session = await getServerSession(authOptions)
    const id = session?.user?.id
    return typeof id === 'string' && allowed.has(id) ? id : null
  } catch {
    return null
  }
}
