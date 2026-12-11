'use client'

import { createContext, useContext, type ReactNode } from 'react'
import { useAuth } from '@/hooks/use-auth'
import { StudioAvatarSpawnApp } from './studio-avatar-spawn-app'

const AvatarCreationAccess = createContext(false)

export function StudioAvatarCreationAccess({ children }: { children: ReactNode }) {
  return <AvatarCreationAccess.Provider value={true}>{children}</AvatarCreationAccess.Provider>
}

export function useAvatarCreationAccess() {
  return useContext(AvatarCreationAccess)
}

export function StudioAvatarCreationForm() {
  const { user } = useAuth()
  return <StudioAvatarSpawnApp userId={user?.id ?? null} startAtConsent />
}
