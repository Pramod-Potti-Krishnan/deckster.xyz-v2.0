'use client'

import { useEffect, useState } from 'react'
import { getLayoutServiceUrl } from '@/lib/layout-service-client'
import { fetchLayoutWithTicket } from '@/lib/studio-layout-api-ticket' // ROW5-BROWSER-TICKET
import type { ThemePalette } from '@/types/textlabs'
import { STUDIO_SHAPE_TARGET_BACKGROUND_ENABLED } from '@/lib/studio-shape-target-background'

export interface DeckThemeToken {
  id:
    | '--theme-primary'
    | '--theme-accent-1'
    | '--theme-accent-2'
    | '--theme-surface'
    | '--theme-text-heading'
    | '--theme-text-body'
  label: string
  color: string
}

function asHex(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  return /^#[0-9a-fA-F]{6}$/.test(trimmed) ? trimmed : undefined
}

function derivePalette(vars: Record<string, unknown>): ThemePalette | null {
  const primary = asHex(vars['--theme-primary'] ?? vars['--theme-color-primary'] ?? vars.primary)
  const secondary = asHex(vars['--theme-primary-dark'] ?? vars['--theme-secondary'] ?? vars['--theme-accent'] ?? vars.secondary)
  const text = asHex(vars['--theme-text-primary'] ?? vars['--theme-text-body'] ?? vars['--theme-text'] ?? vars.text)
  const background = asHex(vars['--theme-bg'] ?? vars['--theme-background'] ?? vars['--theme-bg-alt'] ?? vars.background)
  const accentCandidates = [
    vars['--theme-accent'],
    vars['--theme-accent-1'],
    vars['--theme-accent-2'],
    vars['--theme-accent-3'],
    vars['--theme-primary-light'],
    vars['--theme-tertiary'],
    vars.accent,
    vars.tertiary,
  ]
  const accents = accentCandidates.map(asHex).filter((value): value is string => Boolean(value))
  const mode = typeof vars['--theme-mode'] === 'string' && vars['--theme-mode'] === 'dark' ? 'dark' : undefined

  if (!primary && !secondary && !text && !background && accents.length === 0) return null
  return {
    primary,
    secondary,
    accents,
    text,
    background,
    mode,
  }
}

function deriveTokens(vars: Record<string, unknown>): DeckThemeToken[] {
  const candidates: Array<[DeckThemeToken['id'], string, unknown]> = [
    ['--theme-primary', 'Primary', vars['--theme-primary'] ?? vars['--theme-color-primary'] ?? vars.primary],
    ['--theme-accent-1', 'Accent 1', vars['--theme-accent-1'] ?? vars['--theme-accent'] ?? vars['--theme-primary-light']],
    ['--theme-accent-2', 'Accent 2', vars['--theme-accent-2'] ?? vars['--theme-secondary'] ?? vars['--theme-tertiary']],
    ['--theme-surface', 'Surface', vars['--theme-surface'] ?? vars['--theme-bg-alt'] ?? vars['--theme-background'] ?? vars['--theme-bg']],
    ['--theme-text-heading', 'Heading Text', vars['--theme-text-heading'] ?? vars['--theme-text-primary'] ?? vars['--theme-text']],
    ['--theme-text-body', 'Body Text', vars['--theme-text-body'] ?? vars['--theme-text-secondary'] ?? vars['--theme-text']],
  ]
  return candidates.flatMap(([id, label, value]) => {
    const color = asHex(value)
    return color ? [{ id, label, color }] : []
  })
}

export function useDeckThemePalette(presentationId?: string | null) {
  const [palette, setPalette] = useState<ThemePalette | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [tokens, setTokens] = useState<DeckThemeToken[]>([])
  // J3-SHAPE-FILL-CONTRAST-FE (flag off: never set, stays null): the raw css_variables, for the slide-ground read of the Shape form.
  const [cssVars, setCssVars] = useState<Record<string, unknown> | null>(null)

  useEffect(() => {
    if (!presentationId) {
      setPalette(null)
      setTokens([])
      if (STUDIO_SHAPE_TARGET_BACKGROUND_ENABLED) setCssVars(null)
      setError(null)
      setLoading(false)
      return
    }

    let cancelled = false
    setLoading(true)
    setError(null)

    // Optional local views may import this hook without Layout configuration.
    // Admit the service only when this owned effect is about to request a palette.
    let layoutServiceUrl: string
    try {
      layoutServiceUrl = getLayoutServiceUrl()
    } catch (err) {
      setPalette(null)
      setTokens([])
      if (STUDIO_SHAPE_TARGET_BACKGROUND_ENABLED) setCssVars(null)
      setError(err instanceof Error ? err.message : String(err))
      setLoading(false)
      return () => { cancelled = true }
    }

    fetchLayoutWithTicket(`${layoutServiceUrl}/api/presentations/${encodeURIComponent(presentationId)}/theme/css-variables`, { // ROW5-BROWSER-TICKET
      cache: 'no-store',
    }, presentationId, 'view') // ROW5-BROWSER-TICKET
      .then(async response => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`)
        return response.json()
      })
      .then(data => {
        if (cancelled) return
        const vars = data?.css_variables && typeof data.css_variables === 'object'
          ? data.css_variables
          : data
        setPalette(derivePalette(vars || {}))
        setTokens(deriveTokens(vars || {}))
        if (STUDIO_SHAPE_TARGET_BACKGROUND_ENABLED) setCssVars(vars && typeof vars === 'object' ? vars : null)
      })
      .catch(err => {
        if (cancelled) return
        setPalette(null)
        setTokens([])
        if (STUDIO_SHAPE_TARGET_BACKGROUND_ENABLED) setCssVars(null)
        setError(err instanceof Error ? err.message : String(err))
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [presentationId])

  return { palette, tokens, loading, error, cssVars }
}
