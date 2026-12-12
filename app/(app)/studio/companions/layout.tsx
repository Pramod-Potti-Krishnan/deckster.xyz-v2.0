import type { ReactNode } from 'react'
import { StudioAvatarCreationAccess } from '@/components/studio-avatar-spawn/creation-access-context'
import { avatarCreationOwner } from './creation-access'

export default async function CompanionsLayout({ children }: { children: ReactNode }) {
  const owner = await avatarCreationOwner()
  if (!owner) return children
  return <StudioAvatarCreationAccess owner={owner}>{children}</StudioAvatarCreationAccess>
}
