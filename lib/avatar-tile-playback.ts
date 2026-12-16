// COMP-3 (CA2-231; CHIEF-UX Gold v3: AV-G3.7, AV-G4.1, AV-G6.11, AV-G9, AV-G10).
// Floating presenter tile player sizing, seated clay desk framing, right-dock gesture filter,
// playback-only asset route gate, and Q1 deck presenter mode resolver.
// Pure, import-free, zero DOM/React, zero console.*: safe in any bare vm or client bundle.

export const AVATAR_TILE_PLAYBACK_FLAG = 'NEXT_PUBLIC_STUDIO_AVATAR_TILE_PLAYBACK_ENABLED'

/** Build-time literal gate: exact "true" paired with Studio v4 shell. Default OFF. */
export const AVATAR_TILE_PLAYBACK_ENABLED =
  typeof process !== 'undefined' &&
  process.env.NEXT_PUBLIC_STUDIO_V4_SHELL === 'true' &&
  process.env.NEXT_PUBLIC_STUDIO_AVATAR_TILE_PLAYBACK_ENABLED === 'true'

/** Strict environment gate: exact "true" for both Studio v4 shell and tile playback flag. */
export function avatarTilePlaybackOn(
  env: Readonly<Record<string, string | undefined>> | null | undefined,
): boolean {
  return Boolean(
    env &&
      env.NEXT_PUBLIC_STUDIO_V4_SHELL === 'true' &&
      env[AVATAR_TILE_PLAYBACK_FLAG] === 'true',
  )
}

// ---------------------------------------------------------------------------
// AV-G10 / AV-G10.6: Floating tile bounds (16:9) & corner/chip constants
// ---------------------------------------------------------------------------

export interface TileSize {
  readonly width: number
  readonly height: number
}

export interface TileBoundsForSlide {
  readonly defaultSize: TileSize
  readonly minSize: TileSize
  readonly maxSize: TileSize
}

/** AV-G10.6 slide-width ratios: default 12.5%, min 8.3%, max 25% of painted slide width. */
export const TILE_DEFAULT_WIDTH_RATIO = 0.125
export const TILE_MIN_WIDTH_RATIO = 0.083
export const TILE_MAX_WIDTH_RATIO = 0.25

/** Reference 1920x1080 floating tile anchors (16:9). */
export const TILE_DEFAULT_SIZE: Readonly<TileSize> = Object.freeze({ width: 240, height: 135 })
export const TILE_MIN_SIZE: Readonly<TileSize> = Object.freeze({ width: 160, height: 90 })
export const TILE_MAX_SIZE: Readonly<TileSize> = Object.freeze({ width: 480, height: 270 })
export const TILE_CORNER_MARGIN_PX = 24
export const TILE_CHIP_MAX_SIZE: Readonly<TileSize> = Object.freeze({ width: 220, height: 56 })

/** Upper sanity bound for raw drag/storage dimensions before treating input as corrupted. */
const MAX_SANE_INPUT_DIMENSION = 4096
/** Upper sanity bound for painted slide width in pixels before falling back to 1920x1080 anchors. */
const MAX_SANE_SLIDE_WIDTH = 16384

function derive16By9Height(width: number): number {
  return Math.max(1, Math.round((width * 9) / 16))
}

/**
 * Computes exact 16:9 default (12.5%), min (>= 8.3%), and max (<= 25%) tile bounds for a
 * given painted slide width (AV-G10.6). Falls back cleanly to TILE_DEFAULT_SIZE / TILE_MIN_SIZE /
 * TILE_MAX_SIZE on invalid, non-finite, non-positive, or absurdly huge slide widths.
 */
export function computeTileBoundsForSlide(slideWidthPx: number): TileBoundsForSlide {
  if (
    typeof slideWidthPx !== 'number' ||
    !Number.isFinite(slideWidthPx) ||
    slideWidthPx <= 0 ||
    slideWidthPx > MAX_SANE_SLIDE_WIDTH
  ) {
    return {
      defaultSize: { width: TILE_DEFAULT_SIZE.width, height: TILE_DEFAULT_SIZE.height },
      minSize: { width: TILE_MIN_SIZE.width, height: TILE_MIN_SIZE.height },
      maxSize: { width: TILE_MAX_SIZE.width, height: TILE_MAX_SIZE.height },
    }
  }

  const minWidth = Math.max(1, Math.ceil(slideWidthPx * TILE_MIN_WIDTH_RATIO))
  const maxWidth = Math.max(minWidth, Math.floor(slideWidthPx * TILE_MAX_WIDTH_RATIO))
  const defaultWidth = Math.max(
    minWidth,
    Math.min(maxWidth, Math.round(slideWidthPx * TILE_DEFAULT_WIDTH_RATIO)),
  )

  return {
    defaultSize: { width: defaultWidth, height: derive16By9Height(defaultWidth) },
    minSize: { width: minWidth, height: derive16By9Height(minWidth) },
    maxSize: { width: maxWidth, height: derive16By9Height(maxWidth) },
  }
}

/**
 * Returns the AV-G10.6 first-show default tile size (12.5% of painted slide width at 16:9),
 * falling back to TILE_DEFAULT_SIZE (240x135) on invalid inputs.
 */
export function computeDefaultTileSizeForSlide(slideWidthPx: number): TileSize {
  return computeTileBoundsForSlide(slideWidthPx).defaultSize
}

/**
 * Clamps floating tile width to [min, max] (default [160, 480] or slide-derived [8.3%, 25%])
 * and derives a clean 16:9 height. Falls back to defaultSize (240x135 when slideWidthPx is
 * omitted) for missing, NaN, non-finite, zero/negative, or absurdly huge inputs.
 */
export function clampTileSize(
  input: { width: number; height: number } | null | undefined,
  slideWidthPx?: number,
): TileSize {
  const bounds: TileBoundsForSlide =
    slideWidthPx === undefined
      ? {
          defaultSize: TILE_DEFAULT_SIZE,
          minSize: TILE_MIN_SIZE,
          maxSize: TILE_MAX_SIZE,
        }
      : computeTileBoundsForSlide(slideWidthPx)

  if (!input || typeof input !== 'object') {
    return { width: bounds.defaultSize.width, height: bounds.defaultSize.height }
  }
  const rawW = input.width
  const rawH = input.height
  if (
    typeof rawW !== 'number' ||
    typeof rawH !== 'number' ||
    !Number.isFinite(rawW) ||
    !Number.isFinite(rawH) ||
    rawW <= 0 ||
    rawH <= 0 ||
    rawW > MAX_SANE_INPUT_DIMENSION ||
    rawH > MAX_SANE_INPUT_DIMENSION
  ) {
    return { width: bounds.defaultSize.width, height: bounds.defaultSize.height }
  }

  const width = Math.max(bounds.minSize.width, Math.min(bounds.maxSize.width, Math.round(rawW)))
  const rawDerivedHeight = derive16By9Height(width)
  const height = Math.max(bounds.minSize.height, Math.min(bounds.maxSize.height, rawDerivedHeight))
  return { width, height }
}

/** Clamps a minimized presenter chip within AV-G10 TILE_CHIP_MAX_SIZE (<= 220x56). */
export function clampTileChipSize(input: { width: number; height: number } | null | undefined): TileSize {
  if (!input || typeof input !== 'object') {
    return { width: TILE_CHIP_MAX_SIZE.width, height: TILE_CHIP_MAX_SIZE.height }
  }
  const rawW = input.width
  const rawH = input.height
  if (
    typeof rawW !== 'number' ||
    typeof rawH !== 'number' ||
    !Number.isFinite(rawW) ||
    !Number.isFinite(rawH) ||
    rawW <= 0 ||
    rawH <= 0 ||
    rawW > MAX_SANE_INPUT_DIMENSION ||
    rawH > MAX_SANE_INPUT_DIMENSION
  ) {
    return { width: TILE_CHIP_MAX_SIZE.width, height: TILE_CHIP_MAX_SIZE.height }
  }
  return {
    width: Math.max(1, Math.min(TILE_CHIP_MAX_SIZE.width, Math.round(rawW))),
    height: Math.max(1, Math.min(TILE_CHIP_MAX_SIZE.height, Math.round(rawH))),
  }
}

// ---------------------------------------------------------------------------
// AV-G4.1 & AV-G10.5: Seated clay desk framing inside any valid tile size
// ---------------------------------------------------------------------------

export interface TileSettingGeometry {
  readonly width: number
  readonly height: number
  readonly deskTopY: number
  readonly deskVisibleHeight: number
  readonly figureBottomY: number
  readonly shoulderMarginX: number
  readonly figureMaxWidth: number
}

/**
 * Computes seated clay desk framing geometry for any valid floating tile size (160x90..480x270).
 * - deskTopY sits at ~78% of height (within 70..80%)
 * - deskVisibleHeight >= 8% of height
 * - figureBottomY extends below deskTopY so the chest crop stays hidden behind the desk
 * - shoulderMarginX >= 8% of width on each side
 */
export function computeTileSettingGeometry(
  size: { width: number; height: number },
  slideWidthPx?: number,
): TileSettingGeometry {
  const { width, height } = clampTileSize(size, slideWidthPx)
  const deskTopY = Math.round(height * 0.78)
  const deskVisibleHeight = height - deskTopY
  const figureBottomY = deskTopY + Math.max(2, Math.round(height * 0.04))
  const shoulderMarginX = Math.max(1, Math.round(width * 0.1))
  const figureMaxWidth = Math.max(1, width - shoulderMarginX * 2)

  return {
    width,
    height,
    deskTopY,
    deskVisibleHeight,
    figureBottomY,
    shoulderMarginX,
    figureMaxWidth,
  }
}

// ---------------------------------------------------------------------------
// AV-G3.7: Directional gesture allowlist for docked tile
// ---------------------------------------------------------------------------

export type TileDockSide = 'right' | 'left'

const SCREEN_RIGHT_CLIP_RE = /(?:^|[_\-\s])right(?:$|[_\-\s0-9])/i
const SCREEN_RIGHT_CAMEL_RE = /[a-z]Right(?:$|[A-Z_\-\s0-9])/
const SCREEN_LEFT_CLIP_RE = /(?:^|[_\-\s])left(?:$|[_\-\s0-9])/i
const SCREEN_LEFT_CAMEL_RE = /[a-z]Left(?:$|[A-Z_\-\s0-9])/

/**
 * Filters directional presenter gestures by docked tile side (AV-G3.7).
 * When docked on the right, rejects any screen-right pointing/presenting/turning/looking clip
 * (e.g. point_right, present_right, turn_right, look_right) and falls back to 'neutral'.
 * Mirrors symmetrically when docked on the left so the presenter never gestures off-screen.
 */
export function filterDockGesture(clipName: string, side: TileDockSide): string {
  if (typeof clipName !== 'string') return 'neutral'
  const trimmed = clipName.trim()
  if (trimmed.length === 0) return 'neutral'

  if (side === 'right') {
    if (SCREEN_RIGHT_CLIP_RE.test(trimmed) || SCREEN_RIGHT_CAMEL_RE.test(trimmed)) {
      return 'neutral'
    }
    return trimmed
  }

  if (side === 'left') {
    if (SCREEN_LEFT_CLIP_RE.test(trimmed) || SCREEN_LEFT_CAMEL_RE.test(trimmed)) {
      return 'neutral'
    }
    return trimmed
  }

  return 'neutral'
}

// ---------------------------------------------------------------------------
// AV-G6.11: Playback-only asset route gate (never exposes raw pack URLs)
// ---------------------------------------------------------------------------

export const PLAYBACK_ASSET_KINDS = ['frame', 'clip', 'backdrop', 'desk', 'audio'] as const
export type PlaybackAssetKind = (typeof PLAYBACK_ASSET_KINDS)[number]

export const PLAYBACK_ROUTE_PREFIX = '/api/avatar/playback'
export const PLAYBACK_REFUSAL_STATUS = 404
export const PLAYBACK_REFUSAL_BODY = '{"error":"Not found"}'

const DECK_SLUG_RE = /^[A-Za-z0-9][A-Za-z0-9-]{2,80}$/
const ASSET_KEY_RE = /^[a-z0-9][a-z0-9._/-]{0,120}$/
const RAW_PACK_PREFIX = '/api/avatar/pack/'
const RAW_PACK_RELATIVE = 'api/avatar/pack/'

export interface PlaybackRequestInput {
  enabled: boolean
  deckOptIn: boolean
  deckSlug: string
  assetKind: string
  assetKey: string
  rawUrl?: string
}

export interface PlaybackAllowedResult {
  readonly allowed: true
  readonly status: 200
  readonly routePath: string
  readonly deckSlug: string
  readonly assetKind: PlaybackAssetKind
  readonly assetKey: string
}

export interface PlaybackDeniedResult {
  readonly allowed: false
  readonly status: 404
  readonly body: string
}

export type PlaybackValidationResult = PlaybackAllowedResult | PlaybackDeniedResult

function uniformRefusal(): PlaybackDeniedResult {
  return {
    allowed: false,
    status: PLAYBACK_REFUSAL_STATUS,
    body: PLAYBACK_REFUSAL_BODY,
  }
}

function isSafeAssetKey(assetKey: string): boolean {
  if (!ASSET_KEY_RE.test(assetKey)) return false
  if (assetKey.startsWith('/') || assetKey.endsWith('/')) return false
  if (assetKey.includes('..') || assetKey.includes('\\') || assetKey.includes('%') || assetKey.includes('//')) {
    return false
  }
  const lower = assetKey.toLowerCase()
  if (lower.includes('manifest.json')) return false
  if (lower.includes(RAW_PACK_PREFIX) || lower.includes(RAW_PACK_RELATIVE)) return false
  return true
}

/**
 * Fails closed with a uniform generic 404 refusal on any disabled, opted-out, malformed,
 * traversal, manifest, or raw-pack-URL request. Never leaks raw pack URLs or refusal reasons.
 */
export function validatePlaybackRequest(
  input: PlaybackRequestInput | null | undefined,
): PlaybackValidationResult {
  if (!input || typeof input !== 'object') return uniformRefusal()
  if (input.enabled !== true || input.deckOptIn !== true) return uniformRefusal()
  if (typeof input.deckSlug !== 'string' || !DECK_SLUG_RE.test(input.deckSlug)) {
    return uniformRefusal()
  }
  if (
    typeof input.assetKind !== 'string' ||
    !(PLAYBACK_ASSET_KINDS as readonly string[]).includes(input.assetKind)
  ) {
    return uniformRefusal()
  }
  if (typeof input.assetKey !== 'string' || !isSafeAssetKey(input.assetKey)) {
    return uniformRefusal()
  }
  if (input.rawUrl !== undefined) {
    if (typeof input.rawUrl !== 'string') return uniformRefusal()
    const lowerUrl = input.rawUrl.toLowerCase()
    if (
      lowerUrl.includes(RAW_PACK_PREFIX) ||
      lowerUrl.includes('manifest.json') ||
      lowerUrl.includes('..') ||
      lowerUrl.includes('\\') ||
      lowerUrl.includes('%')
    ) {
      return uniformRefusal()
    }
    if (input.rawUrl.length > 0 && !input.rawUrl.startsWith(`${PLAYBACK_ROUTE_PREFIX}/`)) {
      return uniformRefusal()
    }
  }

  const assetKind = input.assetKind as PlaybackAssetKind
  const routePath = `${PLAYBACK_ROUTE_PREFIX}/${input.deckSlug}/${assetKind}/${input.assetKey}`
  return {
    allowed: true,
    status: 200,
    routePath,
    deckSlug: input.deckSlug,
    assetKind,
    assetKey: input.assetKey,
  }
}

// ---------------------------------------------------------------------------
// CHIEF-UX Q1 ruling: Deck presenter mode resolver
// ---------------------------------------------------------------------------

export const STOCK_PRESENTER_COMPANION_ID = 'felix'

export type DeckPresenterMode = 'owner_companion' | 'stock_companion' | 'none'

export interface DeckPresenterModeInput {
  featureOn: boolean
  deckPresentOptIn: boolean
  narrationMasterOn: boolean
  ownerPrimaryId: string
}

export interface DeckPresenterModeResult {
  readonly mode: DeckPresenterMode
  readonly companionId: string | null
}

/**
 * Resolves the deck presenter mode strictly per CHIEF-UX Q1 ruling:
 * - !featureOn -> none / null
 * - !narrationMasterOn -> none / null
 * - deckPresentOptIn && narrationMasterOn -> owner_companion / ownerPrimaryId
 * - !deckPresentOptIn && narrationMasterOn -> stock_companion / 'felix'
 */
export function resolveDeckPresenterMode(
  input: DeckPresenterModeInput | null | undefined,
): DeckPresenterModeResult {
  if (!input || typeof input !== 'object') {
    return { mode: 'none', companionId: null }
  }
  if (input.featureOn !== true) {
    return { mode: 'none', companionId: null }
  }
  if (input.narrationMasterOn !== true) {
    return { mode: 'none', companionId: null }
  }
  if (input.deckPresentOptIn === true) {
    const ownerId = typeof input.ownerPrimaryId === 'string' ? input.ownerPrimaryId.trim() : ''
    if (ownerId.length > 0) {
      return { mode: 'owner_companion', companionId: ownerId }
    }
    return { mode: 'stock_companion', companionId: STOCK_PRESENTER_COMPANION_ID }
  }
  return { mode: 'stock_companion', companionId: STOCK_PRESENTER_COMPANION_ID }
}
