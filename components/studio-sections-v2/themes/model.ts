// The theme model of the Themes & brand screens: a theme as the design draws it, how a saved theme (Director's profile) becomes one, and how a finished draft becomes the
// saved selection again. Colour rules (OKLab) are the design's own (sections-v2/themes/app.js); nothing here calls a service.
import { HEX, at, con, fit, keep, lab } from './colour'
import { SHIP, type Sv2Palette, type Sv2Theme } from './ship-themes'
import type { BuildThemeSelection } from '@/lib/theme-builder'
import { CANONICAL_THEME_PRESET_IDS, normalizeThemePresetId } from '@/lib/theme-builder'
import type { SavedThemeProfile } from '@/hooks/use-theme-profiles'
import type { BrandRecord } from '@/lib/studio-brand-kit'

export type SlideKind = 'title' | 'text' | 'chart' | 'table' | 'picture'
export type SlideForm = 'light' | 'dark'
export const KD: [SlideKind, string][] = [['title', 'Title'], ['text', 'Text'], ['chart', 'Chart'], ['table', 'Table'], ['picture', 'Picture']]
export const STEPS = ['Start from', 'Colours', 'Fonts', 'Logo and footer', 'Name and save'] as const
export const CONFS = ['', 'Confidential', 'Internal use only', 'Draft']
export const isHex = (c: unknown): c is string => typeof c === 'string' && HEX.test(c)
export const isSerif = (f: string) => f === 'Lora' || f === 'Playfair Display'

/** What the person is making: the five steps' answers. `logo` is a link to a logo image, as the brand details hold it. */
export interface Draft {
  from: string
  name: string
  desc: string
  main: string
  second: string
  hi: string
  hf: string
  bf: string
  /** The heading font was chosen (or already is the theme's own), so covers use it too. */
  hfSet: boolean
  logo: string
  foot: string
  conf: string
  def: boolean
  /** The step the draft was left at. */
  at?: number
}

// dark form of a light theme, following the approved rules: dark ground in the theme's own hue, pale text, accents lifted
const darkOf = (p: Sv2Palette): Sv2Palette => {
  const bg = at(p.hb, 0.2, 1, 0.045), sf = at(p.hb, 0.26, 1, 0.04), ink = at(p.hb, 0.95, 1, 0.012)
  return {
    bg, sf, bd: at(p.hb, 0.42, 1, 0.03), ink, mu: at(p.hb, 0.8, 1, 0.012), hb: p.hb, hi: p.hi, hs: p.hs,
    pr: at(p.pr, Math.min(0.8, Math.max(0.68, lab(p.pr)[0])), 0.9), ac: at(p.ac, Math.min(0.8, Math.max(0.68, lab(p.ac)[0])), 0.9), sc: p.sc,
    ch: p.ch.map(c => fit(c, sf, 3)),
  }
}
export const pal = (t: Sv2Theme, f: SlideForm): Sv2Palette => (f === 'dark' && !t.dk ? darkOf(t.p) : t.p)

/** The shipped presets offered in the Themes page and starting row (the picker's canonical list). Look-ups below still keep all ten in `SHIP`. */
export const OFFERED_SHIP: Sv2Theme[] = SHIP.filter(t => CANONICAL_THEME_PRESET_IDS.some(id => id === t.id))
export const allThemes = (mine: Sv2Theme[]): Sv2Theme[] => [...mine, ...SHIP]
const lookup = (mine: Sv2Theme[], id: string): Sv2Theme | undefined => allThemes(mine).find(t => t.id === id)

const kept = (m: string, s: string, h: string): string[] =>
  keep([m, s, h, at(m, Math.min(0.86, lab(m)[0] + 0.24), 0.8), at(h, Math.min(0.88, lab(h)[0] + 0.2), 0.7)])

/** The theme a draft makes: the three colours are the person's, the rest is worked out and kept readable. */
export function customTheme(d: Draft, mine: Sv2Theme[]): Sv2Theme {
  const b = lookup(mine, d.from) || SHIP[0]
  const m = isHex(d.main) ? d.main : b.p.pr, s2 = isHex(d.second) ? d.second : b.p.sc, h = isHex(d.hi) ? d.hi : b.p.ac
  const same = m === b.p.pr && s2 === b.p.sc && h === b.p.ac
  return {
    ...b, own: true, id: 'draft', name: d.name || 'Your new theme', desc: d.desc, from: b.id, savedId: undefined,
    hf: d.hf, bf: d.bf, df: d.hfSet ? d.hf : b.df, logo: d.logo || undefined, foot: d.foot, conf: d.conf,
    drop: same ? 0 : 5 - kept(m, s2, h).length,
    p: same ? b.p : { ...b.p, pr: m, sc: s2, ac: h, hb: b.dk ? b.p.hb : at(m, Math.min(0.34, lab(m)[0]), 1), hi: '#ffffff', hs: at(m, 0.88, 0.5), ch: kept(m, s2, h) },
  }
}

export const freshDraft = (from: string, mine: Sv2Theme[]): Draft => {
  const b = lookup(mine, from) || SHIP[0]
  return { from: b.id, name: '', desc: '', main: b.p.pr, second: b.p.sc, hi: b.p.ac, hf: b.hf, bf: b.bf, hfSet: !!b.own && b.df === b.hf, logo: b.logo || '', foot: b.foot || '', conf: b.conf || '', def: false }
}

/** The shipped theme a theme comes from, however many copies deep. */
export const rootPreset = (mine: Sv2Theme[], id: string): string => {
  const t = lookup(mine, id)
  if (!t) return SHIP[0].id
  return t.own && t.from && t.from !== id ? rootPreset(mine, t.from) : t.id
}

/** A saved theme (Director's profile) as the design draws it. The three colours are primary, secondary and the accent override; the rest is worked out. */
export function themeFromProfile(p: SavedThemeProfile, brand?: BrandRecord | null): Sv2Theme {
  const sel = p.theme_payload || ({ mode: 'preset' } as BuildThemeSelection)
  const b = SHIP.find(x => x.id === normalizeThemePresetId(sel.preset_id)) || SHIP[0]
  const custom = sel.mode === 'custom', ov = sel.color_overrides || {}
  const d: Draft = {
    from: b.id, name: p.name, desc: p.description || '',
    main: custom && isHex(sel.primary_hex) ? sel.primary_hex : isHex(ov.primary) ? ov.primary : b.p.pr,
    second: custom && isHex(sel.secondary_hex) ? sel.secondary_hex : isHex(ov.secondary) ? ov.secondary : b.p.sc,
    hi: isHex(ov.accent) ? ov.accent : b.p.ac,
    hf: sel.font_family_heading || b.hf, bf: sel.font_family || b.bf, hfSet: !!sel.font_family_heading,
    logo: brand?.logo_url || '', foot: brand?.footer || '', conf: brand?.confidentiality || '', def: false,
  }
  return { ...customTheme(d, []), id: p.id, savedId: p.id, name: p.name, desc: d.desc || `${custom ? 'Custom' : 'Saved'} palette` }
}

/** The selection Director saves for a finished draft. Colours that differ from the base go as a custom palette; fonts go only when the font switch is on. */
export function selectionFromDraft(d: Draft, mine: Sv2Theme[], opts: { fontsOn: boolean; paletteMode: (s: BuildThemeSelection) => 'light' | 'dark' | 'both' }): BuildThemeSelection {
  const b = lookup(mine, d.from) || SHIP[0], root = rootPreset(mine, d.from)
  const m = isHex(d.main) ? d.main : b.p.pr, s2 = isHex(d.second) ? d.second : b.p.sc, h = isHex(d.hi) ? d.hi : b.p.ac
  const same = m === b.p.pr && s2 === b.p.sc && h === b.p.ac
  let sel: BuildThemeSelection = { mode: 'preset', preset_id: root }
  if (!same || b.own) {
    sel = { mode: 'custom', preset_id: root, primary_hex: m, secondary_hex: s2, harmony_preference: 'auto', color_overrides: { accent: h } }
    sel.palette_mode = opts.paletteMode(sel)
  }
  if (opts.fontsOn) {
    if (d.hfSet || d.hf !== b.hf) sel.font_family_heading = d.hf
    if (d.bf !== b.bf) sel.font_family = d.bf
  }
  return sel
}

export const nameTaken = (mine: Sv2Theme[], name: string, except?: string): boolean =>
  allThemes(mine).some(t => t.id !== except && t.name.trim().toLowerCase() === name.trim().toLowerCase())

export const weakMain = (main: string, t: Sv2Theme) => isHex(main) && con(main, t.p.bg) < 4.5
