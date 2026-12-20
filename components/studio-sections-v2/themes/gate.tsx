"use client"
// The account gate of the revised Themes page: the same rule as the library's standalone account boundary (nothing starts until the sign-in is confirmed; a different
// person gets a fresh screen), written here because only the old library files may import that boundary. No sign-in state of its own: it reads useAuth.
import { useRef } from 'react'
import { useAuth } from '@/hooks/use-auth'
import { Sv2ThemesScreen } from './screen'

export function Sv2ThemesGate() {
  const { user, isLoading, isAuthenticated } = useAuth()
  const owner = user?.id && (isAuthenticated || isLoading) ? user.id : null
  const ready = !!owner && isAuthenticated && !isLoading
  const live = useRef({ owner: null as string | null, ready: false })
  live.current = { owner, ready }
  if (!owner) return <p role="status">{isLoading ? 'Verifying your account…' : 'Sign in to view your library.'}</p>
  return <Sv2ThemesScreen key={owner} ready={ready} isReady={() => live.current.owner === owner && live.current.ready} />
}
