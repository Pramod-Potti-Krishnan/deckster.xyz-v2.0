'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSession } from 'next-auth/react'

import {
  DECK_IDENTITY_FORM_EVENT,
  DECK_IDENTITY_STORAGE_KEY,
  buildDeckIdentity,
  isDeckIdentityEnabled,
  readDeckIdentityForm,
  writeDeckIdentityForm,
  type DeckIdentity,
  type DeckIdentityForm,
} from '@/lib/deck-identity'
import { resolveDeckIdentityForm } from '@/lib/deck-identity' // BRAND-KIT-CALLER
import { useStandardBrandKit } from '@/hooks/use-brand-kit' // BRAND-KIT-CALLER
import { isStudioBrandKitEnabled } from '@/lib/studio-brand-kit' // BRAND-KIT-CALLER
import { FIRM_LOGO_CHANGED_EVENT, isAllowedFirmLogoUrl, isFirmLogoUploadClientEnabled } from '@/lib/firm-logo' // CARD4-FIRM-LOGO

/**
 * Reads the two inputs to `deck_identity` — the signed-in profile name and the
 * per-browser "Presenter details" form — and recomputes the wire object when
 * either changes.
 *
 * Returns `null` when the flag is off, so every call site can spread it
 * unconditionally and still emit no `deck_identity` key.
 *
 * The form starts empty on the first render deliberately: reading localStorage
 * during render would mismatch the server-rendered HTML.
 */
export function useDeckIdentity(): DeckIdentity | null {
  const { data: session } = useSession()
  const enabled = isDeckIdentityEnabled()
  const [form, setForm] = useState<DeckIdentityForm>({})
  const brandKit = useStandardBrandKit(enabled && isStudioBrandKitEnabled()) // BRAND-KIT-CALLER (NEXT_PUBLIC_STUDIO_BRAND_KIT): the STANDARD theme's brand record, read once and fail soft; null with the flag off (nothing is fetched) and on any error
  const firmLogoEnabled = enabled && isFirmLogoUploadClientEnabled() // CARD4-FIRM-LOGO
  const [profileFirmLogoUrl, setProfileFirmLogoUrl] = useState<string | null>(null) // CARD4-FIRM-LOGO
  const sessionUserId = (session?.user as { id?: string } | undefined)?.id ?? null // CARD4-FIRM-LOGO

  useEffect(() => { // CARD4-FIRM-LOGO
    if (!firmLogoEnabled || typeof window === 'undefined') { setProfileFirmLogoUrl(null); return } // CARD4-FIRM-LOGO
    let active = true // CARD4-FIRM-LOGO
    let controller: AbortController | null = null // CARD4-FIRM-LOGO
    const loadProfileLogo = () => { // CARD4-FIRM-LOGO
      controller?.abort() // CARD4-FIRM-LOGO
      controller = new AbortController() // CARD4-FIRM-LOGO
      fetch('/api/profile/firm-logo', { cache: 'no-store', signal: controller.signal }) // CARD4-FIRM-LOGO
        .then(async (res) => { // CARD4-FIRM-LOGO
          if (!active) return // CARD4-FIRM-LOGO
          if (!res.ok) { setProfileFirmLogoUrl(null); return } // CARD4-FIRM-LOGO
          const data = await res.json().catch(() => ({})) // CARD4-FIRM-LOGO
          const next = typeof data?.firmLogoUrl === 'string' && isAllowedFirmLogoUrl(data.firmLogoUrl) ? data.firmLogoUrl : null // CARD4-FIRM-LOGO
          setProfileFirmLogoUrl(next) // CARD4-FIRM-LOGO
        }) // CARD4-FIRM-LOGO
        .catch(() => { if (active) setProfileFirmLogoUrl(null) }) // CARD4-FIRM-LOGO
    } // CARD4-FIRM-LOGO
    loadProfileLogo() // CARD4-FIRM-LOGO
    window.addEventListener(FIRM_LOGO_CHANGED_EVENT, loadProfileLogo) // CARD4-FIRM-LOGO
    return () => { // CARD4-FIRM-LOGO
      active = false // CARD4-FIRM-LOGO
      controller?.abort() // CARD4-FIRM-LOGO
      window.removeEventListener(FIRM_LOGO_CHANGED_EVENT, loadProfileLogo) // CARD4-FIRM-LOGO
    } // CARD4-FIRM-LOGO
  }, [firmLogoEnabled, sessionUserId]) // CARD4-FIRM-LOGO

  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return

    const sync = () => setForm(readDeckIdentityForm())
    sync()

    // Same tab (our own writes) + other tabs (the native storage event).
    const onStorage = (event: StorageEvent) => {
      if (event.key && event.key !== DECK_IDENTITY_STORAGE_KEY) return
      sync()
    }
    window.addEventListener(DECK_IDENTITY_FORM_EVENT, sync)
    window.addEventListener('storage', onStorage)
    return () => {
      window.removeEventListener(DECK_IDENTITY_FORM_EVENT, sync)
      window.removeEventListener('storage', onStorage)
    }
  }, [enabled])

  const sessionName = session?.user?.name ?? null

  const card4Identity = useMemo(() => { // CARD4-FIRM-LOGO
    if (!firmLogoEnabled) return null // CARD4-FIRM-LOGO
    return buildDeckIdentity({ sessionName, form, brandKit, profileFirmLogoUrl, now: new Date() }) // CARD4-FIRM-LOGO
  }, [firmLogoEnabled, sessionName, form, brandKit, profileFirmLogoUrl]) // CARD4-FIRM-LOGO

  const baseIdentity = useMemo(() => { // CARD4-FIRM-LOGO
    if (!enabled) return null
    return buildDeckIdentity({ sessionName, form: resolveDeckIdentityForm(brandKit, form), now: new Date() }) // BRAND-KIT-CALLER
  }, [enabled, sessionName, form, brandKit]) // BRAND-KIT-CALLER
  return firmLogoEnabled ? card4Identity : baseIdentity // CARD4-FIRM-LOGO
}

/**
 * The editing half: the current stored form plus a setter that persists and
 * notifies. Used by the Builder's "Presenter details" dialog.
 */
export function useDeckIdentityForm(): {
  form: DeckIdentityForm
  presenter: string | null
  save: (next: DeckIdentityForm) => void
} {
  const { data: session } = useSession()
  const [form, setForm] = useState<DeckIdentityForm>({})

  useEffect(() => {
    if (typeof window === 'undefined') return
    const sync = () => setForm(readDeckIdentityForm())
    sync()
    window.addEventListener(DECK_IDENTITY_FORM_EVENT, sync)
    return () => window.removeEventListener(DECK_IDENTITY_FORM_EVENT, sync)
  }, [])

  const save = useCallback((next: DeckIdentityForm) => {
    setForm(writeDeckIdentityForm(next))
  }, [])

  return { form, presenter: session?.user?.name ?? null, save }
}
