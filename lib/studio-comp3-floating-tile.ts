// OWNER-G (CA2-231 / COMP-3 / AV-G8 & AV-G10):
// Pure geometry, smart corner placement, drag-snap, 16:9 resize, room match,
// and per-deck opt-in logic for the Floating Presenter Tile on published decks.
// Default-OFF behind NEXT_PUBLIC_STUDIO_COMP3_FLOATING_TILE_ENABLED.
// Reuses OWNER-F's lib/avatar-tile-playback.ts exports directly without editing it.

import {
  TILE_CHIP_MAX_SIZE,
  TILE_CORNER_MARGIN_PX,
  TILE_DEFAULT_SIZE,
  TILE_MAX_SIZE,
  TILE_MIN_SIZE,
  clampTileChipSize,
  clampTileSize,
  computeDefaultTileSizeForSlide,
  computeTileBoundsForSlide,
  computeTileSettingGeometry,
  filterDockGesture,
  type TileSize,
} from '@/lib/avatar-tile-playback'

export {
  TILE_CHIP_MAX_SIZE,
  TILE_CORNER_MARGIN_PX,
  TILE_DEFAULT_SIZE,
  TILE_MAX_SIZE,
  TILE_MIN_SIZE,
  clampTileChipSize,
  clampTileSize,
  computeDefaultTileSizeForSlide,
  computeTileBoundsForSlide,
  computeTileSettingGeometry,
  filterDockGesture,
}
export type { TileSize }

export const STUDIO_COMP3_FLOATING_TILE_FLAG = 'NEXT_PUBLIC_STUDIO_COMP3_FLOATING_TILE_ENABLED'

export function isStudioComp3FloatingTileEnabled(
  raw: string | undefined = process.env.NEXT_PUBLIC_STUDIO_COMP3_FLOATING_TILE_ENABLED,
): boolean {
  return raw === 'true'
}

export const STUDIO_COMP3_FLOATING_TILE_ENABLED: boolean =
  process.env.NEXT_PUBLIC_STUDIO_COMP3_FLOATING_TILE_ENABLED === 'true'

export type TileCorner = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right'

export interface TileRect {
  x: number
  y: number
  width: number
  height: number
}

export interface TilePoint {
  x: number
  y: number
}

export interface CornerPlacementResult {
  corner: TileCorner
  rect: TileRect
  overlapArea: number
  excluded: boolean
  startMinimized: boolean
  chipSize: TileSize
  chipRect: TileRect
}

export const COMP3_ROOM_STORAGE_KEY = 'deckster.voiceCall.background.v1'
export type Comp3Room = 'studio' | 'library' | 'city' | 'plain'
export const COMP3_ROOMS: readonly Comp3Room[] = Object.freeze([
  'studio',
  'library',
  'city',
  'plain',
])

export const COMP3_DECK_OPT_IN_STORAGE_KEY = 'deckster.comp3.deckOptIn.v1'

export interface DeckCompanionOptIn {
  presenterEnabled: boolean
  helperEnabled: boolean
}

export const DEFAULT_DECK_COMPANION_OPT_IN: Readonly<DeckCompanionOptIn> = Object.freeze({
  presenterEnabled: false,
  helperEnabled: false,
})

export interface StorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

const CORNER_PRIORITY: readonly TileCorner[] = Object.freeze([
  'bottom-right',
  'bottom-left',
  'top-right',
  'top-left',
])

function finiteNumber(value: number, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

export function rectIntersectionArea(a: TileRect, b: TileRect): number {
  const ax1 = finiteNumber(a.x, 0)
  const ay1 = finiteNumber(a.y, 0)
  const ax2 = ax1 + Math.max(0, finiteNumber(a.width, 0))
  const ay2 = ay1 + Math.max(0, finiteNumber(a.height, 0))

  const bx1 = finiteNumber(b.x, 0)
  const by1 = finiteNumber(b.y, 0)
  const bx2 = bx1 + Math.max(0, finiteNumber(b.width, 0))
  const by2 = by1 + Math.max(0, finiteNumber(b.height, 0))

  const overlapW = Math.max(0, Math.min(ax2, bx2) - Math.max(ax1, bx1))
  const overlapH = Math.max(0, Math.min(ay2, by2) - Math.max(ay1, by1))
  return Math.round(overlapW * overlapH)
}

export function totalOverlapArea(rect: TileRect, obstacles: readonly TileRect[]): number {
  let sum = 0
  for (const obstacle of obstacles) {
    sum += rectIntersectionArea(rect, obstacle)
  }
  return sum
}

export function cornerRectForSlide(
  slideRect: TileRect,
  corner: TileCorner,
  tileSize: TileSize,
  marginPx: number = TILE_CORNER_MARGIN_PX,
): TileRect {
  const sx = finiteNumber(slideRect.x, 0)
  const sy = finiteNumber(slideRect.y, 0)
  const sw = Math.max(0, finiteNumber(slideRect.width, 0))
  const sh = Math.max(0, finiteNumber(slideRect.height, 0))
  const w = Math.max(0, finiteNumber(tileSize.width, TILE_DEFAULT_SIZE.width))
  const h = Math.max(0, finiteNumber(tileSize.height, TILE_DEFAULT_SIZE.height))
  const margin = Math.max(0, finiteNumber(marginPx, TILE_CORNER_MARGIN_PX))

  const maxX = Math.max(sx, sx + sw - margin - w)
  const maxY = Math.max(sy, sy + sh - margin - h)
  const minX = Math.min(sx + margin, maxX)
  const minY = Math.min(sy + margin, maxY)

  switch (corner) {
    case 'top-left':
      return { x: Math.round(minX), y: Math.round(minY), width: Math.round(w), height: Math.round(h) }
    case 'top-right':
      return { x: Math.round(maxX), y: Math.round(minY), width: Math.round(w), height: Math.round(h) }
    case 'bottom-left':
      return { x: Math.round(minX), y: Math.round(maxY), width: Math.round(w), height: Math.round(h) }
    case 'bottom-right':
    default:
      return { x: Math.round(maxX), y: Math.round(maxY), width: Math.round(w), height: Math.round(h) }
  }
}

/**
 * Picks the corner of `slideRect` with the least overlap against `contentRects`
 * while strictly excluding any corner that overlaps `excludedRects` (such as an
 * open helper chat drawer). When no non-excluded corner has zero content overlap,
 * `startMinimized` is `true` so the presenter opens as the compact 220x56 chip.
 */
export function pickEmptiestCorner(
  slideRect: TileRect,
  contentRects: readonly TileRect[],
  tileSize: TileSize,
  marginPx: number = TILE_CORNER_MARGIN_PX,
  excludedRects: readonly TileRect[] = [],
): CornerPlacementResult {
  const clampedTile = clampTileSize(tileSize)
  const chipSize = clampTileChipSize(TILE_CHIP_MAX_SIZE)

  const candidates = CORNER_PRIORITY.map((corner) => {
    const rect = cornerRectForSlide(slideRect, corner, clampedTile, marginPx)
    const excludedOverlap = totalOverlapArea(rect, excludedRects)
    const overlapArea = totalOverlapArea(rect, contentRects)
    return {
      corner,
      rect,
      overlapArea,
      excluded: excludedOverlap > 0,
    }
  })

  const allowed = candidates.filter((c) => !c.excluded)
  const pool = allowed.length > 0 ? allowed : candidates

  let best = pool[0]
  for (let i = 1; i < pool.length; i++) {
    if (pool[i].overlapArea < best.overlapArea) {
      best = pool[i]
    }
  }

  const hasZeroOverlapAllowed = allowed.some((c) => c.overlapArea === 0)
  const startMinimized = !hasZeroOverlapAllowed
  const chipRect = cornerRectForSlide(slideRect, best.corner, chipSize, marginPx)

  return {
    corner: best.corner,
    rect: best.rect,
    overlapArea: best.overlapArea,
    excluded: best.excluded,
    startMinimized,
    chipSize,
    chipRect,
  }
}

/**
 * Snaps a dragged tile position (given by its center or drag target point inside
 * `slideRect`) to the nearest non-excluded corner with `marginPx` (24px) inset.
 */
export function snapTileToNearestCorner(
  slideRect: TileRect,
  dragPoint: TilePoint,
  tileSize: TileSize,
  marginPx: number = TILE_CORNER_MARGIN_PX,
  excludedRects: readonly TileRect[] = [],
): { corner: TileCorner; rect: TileRect } {
  const clampedTile = clampTileSize(tileSize)
  const px = finiteNumber(dragPoint.x, slideRect.x + slideRect.width)
  const py = finiteNumber(dragPoint.y, slideRect.y + slideRect.height)

  const candidates = CORNER_PRIORITY.map((corner) => {
    const rect = cornerRectForSlide(slideRect, corner, clampedTile, marginPx)
    const cx = rect.x + rect.width / 2
    const cy = rect.y + rect.height / 2
    const distSq = (cx - px) * (cx - px) + (cy - py) * (cy - py)
    const excluded = totalOverlapArea(rect, excludedRects) > 0
    return { corner, rect, distSq, excluded }
  })

  const allowed = candidates.filter((c) => !c.excluded)
  const pool = allowed.length > 0 ? allowed : candidates

  let nearest = pool[0]
  for (let i = 1; i < pool.length; i++) {
    if (pool[i].distSq < nearest.distSq) {
      nearest = pool[i]
    }
  }

  return { corner: nearest.corner, rect: nearest.rect }
}

/**
 * Resolves the active tile corner while strictly respecting `excludedRects` (such as an
 * open Q&A / helper chat drawer): if the user's dragged `userCorner` would overlap any
 * excluded rect, it automatically yields to `placementCorner` so the tile NEVER covers chat.
 */
export function resolveActiveTileCorner(input: {
  userCorner: TileCorner | null
  placementCorner: TileCorner
  slideRect: TileRect
  tileSize: TileSize
  marginPx?: number
  excludedRects?: readonly TileRect[]
}): TileCorner {
  if (!input.userCorner) return input.placementCorner
  const excluded = input.excludedRects ?? []
  if (excluded.length === 0) return input.userCorner
  const rect = cornerRectForSlide(
    input.slideRect,
    input.userCorner,
    clampTileSize(input.tileSize),
    input.marginPx ?? TILE_CORNER_MARGIN_PX,
  )
  return totalOverlapArea(rect, excluded) > 0 ? input.placementCorner : input.userCorner
}

/**
 * Aspect-locked 16:9 resize clamped to 160x90..480x270 (and never wider than
 * the slide's inner safe area when `slideWidthPx` is provided).
 */
export function resizeTileAspectLocked(
  startSize: TileSize,
  deltaWidth: number,
  slideWidthPx?: number,
): TileSize {
  const baseWidth = finiteNumber(startSize.width, TILE_DEFAULT_SIZE.width)
  const delta = finiteNumber(deltaWidth, 0)
  let nextWidth = Math.max(TILE_MIN_SIZE.width, Math.min(TILE_MAX_SIZE.width, Math.round(baseWidth + delta)))
  if (typeof slideWidthPx === 'number' && Number.isFinite(slideWidthPx) && slideWidthPx > 0) {
    const maxSlideInner = Math.max(TILE_MIN_SIZE.width, slideWidthPx - TILE_CORNER_MARGIN_PX * 2)
    nextWidth = Math.min(nextWidth, maxSlideInner)
  }
  const derivedHeight = Math.max(TILE_MIN_SIZE.height, Math.round((nextWidth * 9) / 16))
  return clampTileSize({ width: nextWidth, height: derivedHeight })
}

export function isComp3Room(value: unknown): value is Comp3Room {
  return value === 'studio' || value === 'library' || value === 'city' || value === 'plain'
}

export function readComp3Room(storage?: StorageLike | null): Comp3Room {
  const target = storage !== undefined
    ? storage
    : typeof window !== 'undefined' && window?.localStorage
      ? window.localStorage
      : null
  if (!target) return 'studio'
  try {
    const raw = target.getItem(COMP3_ROOM_STORAGE_KEY)
    return isComp3Room(raw) ? raw : 'studio'
  } catch {
    return 'studio'
  }
}

export function writeComp3Room(storage: StorageLike | null | undefined, room: Comp3Room): Comp3Room {
  const safeRoom: Comp3Room = isComp3Room(room) ? room : 'studio'
  const target = storage !== undefined
    ? storage
    : typeof window !== 'undefined' && window?.localStorage
      ? window.localStorage
      : null
  if (target) {
    try {
      target.setItem(COMP3_ROOM_STORAGE_KEY, safeRoom)
    } catch {
      // Storage unavailable or quota full — fail soft.
    }
  }
  return safeRoom
}

function normalizeDeckKey(deckKey: string | null | undefined): string {
  return typeof deckKey === 'string' ? deckKey.trim() : ''
}

function readAllDeckOptIns(storage?: StorageLike | null): Record<string, DeckCompanionOptIn> {
  const target = storage !== undefined
    ? storage
    : typeof window !== 'undefined' && window?.localStorage
      ? window.localStorage
      : null
  if (!target) return {}
  try {
    const raw = target.getItem(COMP3_DECK_OPT_IN_STORAGE_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    const out: Record<string, DeckCompanionOptIn> = {}
    for (const [key, entry] of Object.entries(parsed as Record<string, unknown>)) {
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue
      const rec = entry as Record<string, unknown>
      out[key] = {
        presenterEnabled: rec.presenterEnabled === true,
        helperEnabled: rec.helperEnabled === true,
      }
    }
    return out
  } catch {
    return {}
  }
}

export function readDeckCompanionOptIn(
  storage: StorageLike | null | undefined,
  deckKey: string | null | undefined,
): DeckCompanionOptIn {
  const key = normalizeDeckKey(deckKey)
  if (!key) return { ...DEFAULT_DECK_COMPANION_OPT_IN }
  const all = readAllDeckOptIns(storage)
  const found = all[key]
  if (!found) return { ...DEFAULT_DECK_COMPANION_OPT_IN }
  return {
    presenterEnabled: found.presenterEnabled === true,
    helperEnabled: found.helperEnabled === true,
  }
}

export function writeDeckCompanionOptIn(
  storage: StorageLike | null | undefined,
  deckKey: string | null | undefined,
  patch: Partial<DeckCompanionOptIn>,
): DeckCompanionOptIn {
  const key = normalizeDeckKey(deckKey)
  const current = readDeckCompanionOptIn(storage, key)
  const next: DeckCompanionOptIn = {
    presenterEnabled:
      typeof patch.presenterEnabled === 'boolean' ? patch.presenterEnabled : current.presenterEnabled,
    helperEnabled:
      typeof patch.helperEnabled === 'boolean' ? patch.helperEnabled : current.helperEnabled,
  }
  if (!key) return next
  const target = storage !== undefined
    ? storage
    : typeof window !== 'undefined' && window?.localStorage
      ? window.localStorage
      : null
  if (target) {
    try {
      const all = readAllDeckOptIns(target)
      all[key] = next
      target.setItem(COMP3_DECK_OPT_IN_STORAGE_KEY, JSON.stringify(all))
    } catch {
      // Storage unavailable — keep in-memory state.
    }
  }
  return next
}

export function shouldShowFloatingPresenterTile(
  flagEnabled: boolean,
  optIn: DeckCompanionOptIn | null | undefined,
): boolean {
  return flagEnabled === true && optIn?.presenterEnabled === true
}

/**
 * High-contrast palette tokens for floating presenter tile controls, captions,
 * and minimized chip in both light and dark themes (each fg/bg pair >= 4.5:1).
 */
export const COMP3_CONTRAST_TOKENS = Object.freeze({
  light: Object.freeze({
    chipBg: '#ffffff',
    chipFg: '#172320',
    chipMutedFg: '#3f534c',
    controlBg: '#172320',
    controlFg: '#ffffff',
    captionBg: '#141c1a',
    captionFg: '#f8faf9',
    optInBg: '#ffffff',
    optInFg: '#172320',
    optInMutedFg: '#42554e',
    optInTrackOn: '#1f6459',
    optInTrackOff: '#576862',
  }),
  dark: Object.freeze({
    chipBg: '#162021',
    chipFg: '#f2f7f5',
    chipMutedFg: '#b8cac3',
    controlBg: '#0d1415',
    controlFg: '#f8faf9',
    captionBg: '#0b1011',
    captionFg: '#ffffff',
    optInBg: '#1b2627',
    optInFg: '#f2f7f5',
    optInMutedFg: '#b8cac3',
    optInTrackOn: '#287a6e',
    optInTrackOff: '#4f605b',
  }),
})

function parseHexChannel(hex: string, offset: number): number {
  const n = Number.parseInt(hex.slice(offset, offset + 2), 16) / 255
  return n <= 0.03928 ? n / 12.92 : Math.pow((n + 0.055) / 1.055, 2.4)
}

export function relativeLuminance(hex: string): number {
  const clean = hex.replace(/^#/, '')
  const full = clean.length === 3
    ? clean[0] + clean[0] + clean[1] + clean[1] + clean[2] + clean[2]
    : clean
  const r = parseHexChannel(full, 0)
  const g = parseHexChannel(full, 2)
  const b = parseHexChannel(full, 4)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

export function contrastRatio(hexA: string, hexB: string): number {
  const l1 = relativeLuminance(hexA)
  const l2 = relativeLuminance(hexB)
  const lighter = Math.max(l1, l2)
  const darker = Math.min(l1, l2)
  return Number(((lighter + 0.05) / (darker + 0.05)).toFixed(2))
}
