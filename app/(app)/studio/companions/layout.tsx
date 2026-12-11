import type { ReactNode } from 'react'
import { StudioAvatarCreationAccess } from '@/components/studio-avatar-spawn/creation-access-context'
import { hasAvatarCreationAccess } from './creation-access'

export default async function CompanionsLayout({ children }: { children: ReactNode }) {
  if (!(await hasAvatarCreationAccess())) return children
  return <StudioAvatarCreationAccess>{children}</StudioAvatarCreationAccess>
}
