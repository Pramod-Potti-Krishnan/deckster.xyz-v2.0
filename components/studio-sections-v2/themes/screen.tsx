"use client"
// The revised Themes & brand page: the existing Theme proxy calls (hooks/use-theme-profiles.ts, hooks/use-brand-kit.ts) handed to the screen. No URL of its own.
import { useCallback, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import { useTheme } from 'next-themes'
import { useAuth } from '@/hooks/use-auth'
import { useThemeProfiles } from '@/hooks/use-theme-profiles'
import { getBrandKit } from '@/hooks/use-brand-kit'
import { lastBuilderSessionKey } from '@/lib/last-builder-session'
import { getStudioWorkflowHref } from '@/lib/studio-workflow'
import { THEME_FONT_SELECTION_ENABLED } from '@/lib/theme-fonts'
import { BRAND_KIT_ENABLED, useBrandKitDraft } from '@/components/studio-libraries/brand-kit-panel'
import { Sv2ThemesApp } from './app'
import type { Sv2Features, Sv2ThemesApi } from './types'

const FEATURES: Sv2Features = { brandKit: BRAND_KIT_ENABLED, fonts: THEME_FONT_SELECTION_ENABLED }
const STUDIO_THEME_ACTIONS_V1_ENABLED = process.env.NEXT_PUBLIC_STUDIO_THEME_ACTIONS_V1_ENABLED === 'true'

/** `isReady` reads the live account state (confirmed sign-in, not loading); the gate remounts this screen when the signed-in person changes. */
export function Sv2ThemesScreen({ ready, isReady }: { ready: boolean; isReady: () => boolean }) {
  const { listThemes, saveTheme, setStandardTheme, clearStandardTheme, renameTheme, deleteTheme } = useThemeProfiles()
  const kit = useBrandKitDraft(BRAND_KIT_ENABLED)
  const router = useRouter()
  const { user } = useAuth()
  const { resolvedTheme } = useTheme()
  const api = useMemo<Sv2ThemesApi>(() => ({
    canStart: isReady,
    list: async () => (await listThemes())?.themes ?? null,
    save: a => saveTheme(a),
    setStandard: id => setStandardTheme(id),
    clearStandard: () => clearStandardTheme(),
    rename: (id, name) => renameTheme(id, name),
    remove: id => deleteTheme(id),
    brandOf: async id => { const r = await getBrandKit(id); return r.ok ? r.value ?? null : null },
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [ready])
  // The same hand-off as the library's "Choose theme in Studio" (components/studio-libraries/studio-workflow-action.tsx).
  const openInStudio = useCallback((savedThemeId?: string) => {
    if (!isReady()) return
    if (STUDIO_THEME_ACTIONS_V1_ENABLED) {
      router.push(getStudioWorkflowHref('theme', undefined, savedThemeId))
      return
    }
    const userId = user?.id ?? user?.email
    let sessionId: string | undefined
    try { sessionId = userId ? window.localStorage.getItem(lastBuilderSessionKey(userId)) || undefined : undefined } catch { /* a new Studio is opened instead */ }
    router.push(getStudioWorkflowHref('theme', sessionId, savedThemeId))
  }, [isReady, user, router])
  return STUDIO_THEME_ACTIONS_V1_ENABLED
    ? <Sv2ThemesApp api={api} kit={kit} features={FEATURES} openInStudio={openInStudio} dark={resolvedTheme === 'dark'} owner={user?.id ?? ''} />
    : <Sv2ThemesApp api={api} kit={kit} features={FEATURES} openInStudio={openInStudio} dark={resolvedTheme === 'dark'} />
}
