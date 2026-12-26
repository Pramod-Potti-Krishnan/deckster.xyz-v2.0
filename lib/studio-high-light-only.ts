// HIGH-LIGHT-ONLY (DECK-1, CHIEF CA2-1092, 24 Dec 2026): at the speeds High and Extra High the Studio offers light themes only, for now.
// Flag NEXT_PUBLIC_STUDIO_HIGH_LEVELS_LIGHT_ONLY_ENABLED (exact "true", default off, build-time). Off, every function here says "nothing is held" and the app is what it was.
//
// WHAT IS HELD (never switched): a dark choice is greyed when High or Extra High is chosen, and High and Extra High are greyed when a dark theme is chosen. Each greyed thing says REASON.
//   - Before a build: the dark-only presets (corporate_dark, gilded_noir, mission_amber), the "Dark" choice of the Deck mode control, and the High / Extra High rows of the speed menu and the level picker.
//   - A finished deck: the theme panel greys "Rebuild in dark" for a deck whose level is High or Extra High.
//   - Nothing changes by itself: no theme and no level is ever written for the person. A choice that is ALREADY made stays (a dark theme with High, both chosen before): it stays chosen and
//     selectable, the sentence is shown, and the person decides. This file only answers "is this option held?"; it holds the page's choices in a tiny read-only mirror (publish / read) and never calls a handler.
//
// HOW THE APP KNOWS A THEME IS DARK: the theme selection (BuildThemeSelection) says it. A preset, a custom (brand colour) palette or Auto is dark when its `palette_mode` is 'dark' (the Deck mode control writes it,
// a saved theme keeps it), and a dark-only preset (corporate_dark, gilded_noir, mission_amber and the aliases dark-mode / dark_mode) is dark by itself. 'both' and 'light' are not dark. Colours are not looked at:
// the app itself does not treat a custom palette with dark colours and palette_mode 'light' as dark (Theme Builder paints from palette_mode).
//
// Level ids are the thinking levels of lib/studio-thinking-levels.ts: 'best' is High (L3) and 'max' is Extra High (L4).
import { useSyncExternalStore } from 'react'
import { isDarkOnlyPreset } from '@/lib/studio-theme-dark-toggle'

/** Next inlines the literal `process.env.NEXT_PUBLIC_...` at the call site; the try only guards sandboxes without `process` (the node tests). Exact "true" only. */
function readHighLightOnlyFlag(): boolean {
  try {
    return process.env.NEXT_PUBLIC_STUDIO_HIGH_LEVELS_LIGHT_ONLY_ENABLED === 'true'
  } catch {
    return false
  }
}
export const HIGH_LIGHT_ONLY_ENABLED = readHighLightOnlyFlag()

/** The one sentence every greyed thing says (CHIEF's words). */
export const HIGH_LIGHT_ONLY_REASON = 'High and Extra High come in light themes for now.'

/** The slice of a theme selection this file reads. Anything else on the object is ignored. */
export interface HighLightOnlyTheme { mode?: unknown; preset_id?: unknown; palette_mode?: unknown }

/** High (L3, 'best') and Extra High (L4, 'max'). */
export const isHighLevel = (level: unknown): boolean => level === 'best' || level === 'max'

/** A theme the app knows is dark: its palette_mode is 'dark', or it is a dark-only preset. Missing, Auto without a mode, 'light' and 'both' are not dark. */
export function themeIsDark(theme: HighLightOnlyTheme | null | undefined): boolean {
  if (!theme || typeof theme !== 'object') return false
  return theme.palette_mode === 'dark' || isDarkOnlyPreset(theme)
}

/** A dark preset OPTION (before it is chosen): the dark-only presets, by id. */
export const presetOptionIsDark = (presetId: unknown): boolean => isDarkOnlyPreset({ mode: 'preset', preset_id: presetId })

/** A dark choice is held back: the switch is on, the level is High or Extra High, the choice is dark, and it is not the choice already made. */
export function darkChoiceHeld(on: boolean, level: unknown, choiceIsDark: boolean, choiceIsCurrent: boolean): boolean {
  return on && isHighLevel(level) && choiceIsDark && !choiceIsCurrent
}

/** A preset option is held back at High / Extra High when it is dark-only and not the preset already chosen (`selected`). */
export function presetHeld(on: boolean, level: unknown, presetId: unknown, selected: boolean): boolean {
  return darkChoiceHeld(on, level, presetOptionIsDark(presetId), selected)
}

/** A speed (level) option is held back when it is High or Extra High, the chosen theme is dark, and it is not the level already chosen. */
export function levelHeld(on: boolean, optionLevel: unknown, theme: HighLightOnlyTheme | null | undefined, currentLevel: unknown): boolean {
  return on && isHighLevel(optionLevel) && themeIsDark(theme) && optionLevel !== currentLevel
}

/** Both are chosen (a dark theme and High or Extra High): the sentence is shown; nothing is switched. */
export function bothChosen(on: boolean, level: unknown, theme: HighLightOnlyTheme | null | undefined): boolean {
  return on && isHighLevel(level) && themeIsDark(theme)
}

/** The sentence for the Deck mode control: shown whenever the level is High or Extra High (Dark is greyed, or both are chosen). Null: nothing to say. */
export function deckModeNote(on: boolean, level: unknown): string | null {
  return on && isHighLevel(level) ? HIGH_LIGHT_ONLY_REASON : null
}

// ---------------------------------------------------------------------------------------------------------------- the speed menu and the level picker
/** One row of the speed menu or one stop of the level picker, as far as this file reads it. */
export interface HeldRowLike { level?: unknown; id?: unknown }

/**
 * The speed menu's rows (lib/studio-chat-v2.ts ChatV2SpeedRow) with the held ones drawn the way a refused row is: state 'refused' (aria-disabled, greyed) and the reason as the row's line.
 * A row that is already chosen keeps its state; when both are chosen its line says the reason. Switch off, or nothing held: the very same array comes back.
 */
export function speedRowsWithLightOnly<T extends { level: unknown; state: string; selected: boolean; line: string }>(rows: T[], theme: HighLightOnlyTheme | null | undefined, currentLevel: unknown, on: boolean = HIGH_LIGHT_ONLY_ENABLED): T[] {
  if (!on || !themeIsDark(theme)) return rows
  let changed = false
  const next = rows.map(row => {
    if (!isHighLevel(row.level)) return row
    if (row.selected) { changed = true; return { ...row, line: HIGH_LIGHT_ONLY_REASON } }
    if (row.state === 'selectable' && levelHeld(on, row.level, theme, currentLevel)) { changed = true; return { ...row, state: 'refused', line: HIGH_LIGHT_ONLY_REASON } } // a row the plan already refuses (or that is coming soon) keeps its own words
    return row
  })
  return changed ? next : rows
}

/** A stop of the level picker (lib/studio-thinking-levels.ts ThinkingStopView) with the reason when it is held. */
export type StopWithReason<S> = S & { reason?: string }

/** The level picker's stops: a held stop is `disabled` (the picker's own greyed pattern) and carries the reason. Switch off, or nothing held: the very same array. */
export function stopsWithLightOnly<S extends { id: unknown; disabled: boolean }>(stops: S[], theme: HighLightOnlyTheme | null | undefined, currentLevel: unknown, on: boolean = HIGH_LIGHT_ONLY_ENABLED): Array<StopWithReason<S>> {
  if (!on || !themeIsDark(theme)) return stops
  let changed = false
  const next = stops.map(stop => {
    if (stop.disabled || !levelHeld(on, stop.id, theme, currentLevel)) return stop // a stop the plan already refuses keeps its own reason
    changed = true
    return { ...stop, disabled: true, reason: HIGH_LIGHT_ONLY_REASON }
  })
  return changed ? next : stops
}

/** A saved theme (My themes) is held back at High / Extra High when its stored selection is dark and it is not the saved theme already chosen (`selected`). */
export function savedThemeHeld(on: boolean, level: unknown, payload: HighLightOnlyTheme | null | undefined, selected: boolean): boolean {
  return darkChoiceHeld(on, level, themeIsDark(payload), selected)
}

/** The theme dropdown's options (theme-dropdown-picker.tsx ThemeDropdownOption) with `blocked` set on the held ones. Nothing held: the very same array. */
export function optionsWithLightOnly<T extends { id: string }>(options: T[], isHeld: (id: string) => boolean): Array<T & { blocked?: string }> {
  if (!options.some(option => isHeld(option.id))) return options
  return options.map(option => (isHeld(option.id) ? { ...option, blocked: HIGH_LIGHT_ONLY_REASON } : option))
}

/** The reason a held stop carries (undefined for any other stop). */
export const stopReason = (stop: unknown): string | undefined => (stop && typeof stop === 'object' ? (stop as { reason?: string }).reason : undefined)

/**
 * The level picker's view (lib/studio-thinking-levels.ts ThinkingView) with the held stops greyed and, when High or Extra High is the level already chosen on a dark theme (both chosen before),
 * the sentence in the line and the value text. Switch off, or nothing to say: the very same view object.
 */
export function viewWithLightOnly<V extends { stops: Array<{ id: unknown; disabled: boolean }>; title: string; line: string; valueText: string }>(view: V, level: unknown, theme: HighLightOnlyTheme | null | undefined, on: boolean = HIGH_LIGHT_ONLY_ENABLED): V {
  if (!on) return view
  const stops = stopsWithLightOnly(view.stops, theme, level, on)
  const both = bothChosen(on, level, theme)
  if (stops === view.stops && !both) return view
  return { ...view, stops, ...(both ? { line: HIGH_LIGHT_ONLY_REASON, valueText: `${view.title}. ${HIGH_LIGHT_ONLY_REASON}` } : {}) }
}

// ---------------------------------------------------------------------------------------------------------------- the read-only mirror of the page's two choices
// The level picker needs the chosen theme and the theme panels need the chosen level, and they are drawn in different parts of the page. The composer (which has both) publishes them here after each render;
// everything else reads. Publishing writes nothing back into the page: no handler is ever called from here.
export interface HighLightOnlyFacts { level: string; theme: HighLightOnlyTheme | null }
const EMPTY: HighLightOnlyFacts = { level: 'auto', theme: null }
let facts: HighLightOnlyFacts = EMPTY
const listeners = new Set<() => void>()
const keyOf = (f: HighLightOnlyFacts) => `${f.level}|${f.theme ? `${String(f.theme.mode ?? '')}|${String(f.theme.preset_id ?? '')}|${String(f.theme.palette_mode ?? '')}` : ''}`

export const studioHighLightOnly = {
  get: (): HighLightOnlyFacts => facts,
  /** Keeps only what is read (level, mode, preset, palette_mode); a call that changes nothing notifies nobody. */
  publish(level: unknown, theme: HighLightOnlyTheme | null | undefined): void {
    const next: HighLightOnlyFacts = {
      level: typeof level === 'string' ? level : 'auto',
      theme: theme && typeof theme === 'object' ? { mode: theme.mode, preset_id: theme.preset_id, palette_mode: theme.palette_mode } : null,
    }
    if (keyOf(next) === keyOf(facts)) return
    facts = next
    listeners.forEach(listener => listener())
  },
  subscribe(listener: () => void): () => void {
    listeners.add(listener)
    return () => { listeners.delete(listener) }
  },
  reset(): void { facts = EMPTY; listeners.forEach(listener => listener()) },
}

/** One read of the mirror (the server and the first client render see the same snapshot). Call it only behind HIGH_LIGHT_ONLY_ENABLED (a build-time constant), so a build with the switch off never calls a hook here. */
export function useHighLightOnlyFacts(): HighLightOnlyFacts {
  return useSyncExternalStore(studioHighLightOnly.subscribe, studioHighLightOnly.get, studioHighLightOnly.get)
}
