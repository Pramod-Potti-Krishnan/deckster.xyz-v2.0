'use client'

import { createContext, useContext, type ReactNode } from 'react'
import { useAuth } from '@/hooks/use-auth'
import { LiveAvatarJourney, type PhotoTerms } from './live-avatar-journey'
import { StudioAvatarSpawnApp } from './studio-avatar-spawn-app'

const AvatarCreationAccess = createContext(false)

// A cached layout or route can outlive the server session that authorized it.
// Recheck against the current browser session. All API actions still require
// independent server authentication and authorization.
function useCurrentOwner(owner: string) {
  const { user, isAuthenticated, isLoading } = useAuth()
  return !isLoading && isAuthenticated && Boolean(owner) && user?.id === owner
}

export function StudioAvatarCreationAccess({ owner, children }: { owner: string; children: ReactNode }) {
  const current = useCurrentOwner(owner)
  return <AvatarCreationAccess.Provider value={current}>{children}</AvatarCreationAccess.Provider>
}

export function useAvatarCreationAccess() {
  return useContext(AvatarCreationAccess)
}

export function StudioAvatarCreationForm({ owner, terms }: { owner: string; terms?: PhotoTerms | null }) {
  const current = useCurrentOwner(owner)
  if (!current) return null
  if (process.env.NEXT_PUBLIC_STUDIO_AVATAR_SPAWN_LIVE === 'true' && process.env.NEXT_PUBLIC_STUDIO_MY_COMPANIONS === 'true') {
    return <LiveAvatarJourney key={owner} owner={owner} terms={terms ?? null} />
  }
  return <StudioAvatarSpawnApp userId={owner} startAtConsent />
}
