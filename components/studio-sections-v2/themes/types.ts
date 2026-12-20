import type { Draft, SlideForm, SlideKind } from './model'
import type { SlidePart } from './slide'
import type { SavedThemeProfile } from '@/hooks/use-theme-profiles'
import type { BuildThemeSelection } from '@/lib/theme-builder'
import type { BrandRecord } from '@/lib/studio-brand-kit'

export type Sv2View = 'themes' | 'theme' | 'create' | 'fail'
export type Sv2Dlg = '' | 'big' | 'use' | 'more' | 'ren' | 'rm' | 'saving' | 'saved' | 'leave' | 'logo'

/** Everything the screen remembers while it is open. */
export interface Sv2State {
  view: Sv2View
  q: string
  filt: 'All' | 'Light and dark' | 'Dark only'
  id: string
  kind: SlideKind
  form: SlideForm
  part: SlidePart
  d: Draft | null
  step: number
  err: '' | 'name' | 'save'
  dlg: Sv2Dlg
  rn?: string
  rnErr?: string
}

/** The calls the screen makes. The real ones are the existing Theme proxy routes (hooks/use-theme-profiles.ts); a test or a picture harness hands in its own. */
export interface Sv2ThemesApi {
  /** False while the account is not confirmed: nothing is sent. */
  canStart(): boolean
  list(): Promise<SavedThemeProfile[] | null>
  save(a: { name: string; description: string; theme: BuildThemeSelection; setStandard: boolean }): Promise<SavedThemeProfile | null>
  setStandard(id: string): Promise<SavedThemeProfile | null>
  clearStandard(): Promise<boolean>
  rename(id: string, name: string): Promise<SavedThemeProfile | null>
  remove(id: string): Promise<boolean>
  /** The saved brand details of one theme (the selected one only); null when none or when brand details are not switched on. */
  brandOf(id: string): Promise<BrandRecord | null>
}

export interface Sv2Features {
  /** NEXT_PUBLIC_STUDIO_BRAND_KIT: logo link, footer, notice and colours from a logo. */
  brandKit: boolean
  /** NEXT_PUBLIC_THEME_FONT_SELECTION_ENABLED: the eight fonts can be saved. */
  fonts: boolean
}
