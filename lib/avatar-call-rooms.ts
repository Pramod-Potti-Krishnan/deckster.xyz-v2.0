// CC-1 Companion Call Rooms (OWNER-F; CHIEF-UX 16 Dec 2026 Look Rules 1-2 + panels.py + OWNER-G 03:14Z prop contract).
// Pure, import-free, zero-React, zero-console, zero-time, zero-Math.random module:
//  - Default-OFF flag NEXT_PUBLIC_STUDIO_AVATAR_CALL_ROOMS_ENABLED (exact "true").
//  - Four static room variants: 'studio' (default), 'library', 'city', and 'plain' (today's wall + desk),
//    each in day ('light') and evening ('dark') palettes matching panels.py.
//  - Wide aspect-preserving cover framing (1000x545 wide room centered on panels.py's 420x545 core):
//    fills narrow, desktop, and expanded 16:9 stages cleanly with scaleX === scaleY (never stretches).
//  - Static offscreen canvas cache keyed by (room, theme, width, height) with soft blur (2.2px scaled)
//    so every animation frame is a single zero-flicker blit (0 rest background pixel diff, 0 motion).
//  - Room-matched foreground desk gradient + sheetOpen seated-bust framing shift (desk=300/545, scale=0.72)
//    so an open bottom sheet never covers the companion's face.

export const AVATAR_CALL_ROOMS_FLAG = 'NEXT_PUBLIC_STUDIO_AVATAR_CALL_ROOMS_ENABLED'

/** Build-time literal check so Next.js can inline the default-OFF flag into client bundles. */
export const AVATAR_CALL_ROOMS_ENABLED =
  typeof process !== 'undefined' &&
  process.env.NEXT_PUBLIC_STUDIO_AVATAR_CALL_ROOMS_ENABLED === 'true'

/** Default-OFF gate: only the exact string "true" enables CC-1 Companion Call Rooms. */
export function avatarCallRoomsOn(
  env?: Readonly<Record<string, string | undefined>> | null,
): boolean {
  if (env === null) return false
  const target = env ?? (typeof process !== 'undefined' ? process.env : undefined)
  return target?.[AVATAR_CALL_ROOMS_FLAG] === 'true'
}

export type CallRoomId = 'studio' | 'library' | 'city' | 'plain'
export type CallRoomTheme = 'light' | 'dark'

export const CALL_ROOM_IDS: readonly CallRoomId[] = Object.freeze([
  'studio',
  'library',
  'city',
  'plain',
])

export const DEFAULT_CALL_ROOM: CallRoomId = 'studio'

/** Normalizes any unknown/omitted room choice to 'studio' (CHIEF-UX Look Rule 2). Exact lowercase match only. */
export function normalizeCallRoom(raw?: unknown): CallRoomId {
  if (raw === 'studio' || raw === 'library' || raw === 'city' || raw === 'plain') {
    return raw
  }
  return DEFAULT_CALL_ROOM
}

export interface CallRoomDocumentLike {
  readonly documentElement?: {
    readonly classList?: { contains(className: string): boolean }
    getAttribute?(name: string): string | null
  } | null
}

/**
 * Resolves day ('light') vs evening ('dark') for the active room.
 * When `darkTheme` is explicitly provided (OWNER-G prop contract), it overrides DOM detection;
 * when omitted, falls back cleanly to `.dark` class or `data-theme="dark"` on `documentElement`.
 */
export function resolveCallRoomTheme(
  darkTheme?: boolean,
  doc?: CallRoomDocumentLike | null,
): CallRoomTheme {
  if (typeof darkTheme === 'boolean') return darkTheme ? 'dark' : 'light'
  if (!doc) return 'light'
  try {
    const el = doc.documentElement
    if (!el) return 'light'
    try {
      if (el.classList?.contains('dark')) return 'dark'
    } catch {
      // Ignore hostile or detached classList implementations and continue to attribute check.
    }
    try {
      const attr = el.getAttribute?.('data-theme')
      if (typeof attr === 'string' && attr.trim().toLowerCase() === 'dark') return 'dark'
    } catch {
      // Ignore hostile getAttribute implementations and fall back to light.
    }
    return 'light'
  } catch {
    return 'light'
  }
}

// ---- Exact panels.py room constants, palettes, and UI contrast tokens -----------------------

/** Core portrait reference dimensions from panels.py (420x545). */
export const CALL_ROOM_CORE_WIDTH = 420
export const CALL_ROOM_BASE_HEIGHT = 545
/** Wide continuous room width centered on x = 210 (x in [-290, 710]) so 16:9 expanded views fill cleanly without stretching. */
export const CALL_ROOM_WIDE_WIDTH = 1000
export const CALL_ROOM_CENTER_X = 210
export const CALL_ROOM_MIN_X = CALL_ROOM_CENTER_X - CALL_ROOM_WIDE_WIDTH / 2 // -290
export const CALL_ROOM_MAX_X = CALL_ROOM_CENTER_X + CALL_ROOM_WIDE_WIDTH / 2 // 710
export const CALL_ROOM_BLUR_STD_DEV = 2.2

/** Seated desk ratios and sheetOpen bust scale directly matching panels.py (404/545 default, 300/545 + 0.72 scale with sheet open). */
export const CALL_ROOM_DEFAULT_DESK_TOP_RATIO = 404 / 545
export const CALL_ROOM_SHEET_DESK_TOP_RATIO = 300 / 545
export const CALL_ROOM_SHEET_BUST_SCALE = 0.72
export const CALL_ROOM_HEAD_TOP_RATIO = 0.1
export const CALL_ROOM_BUST_VISIBLE_FRACTION = 0.94
export const CALL_ROOM_FULLBODY_VISIBLE_FRACTION = 0.68
export const CALL_ROOM_MAX_CENTER_OFFSET = 0.2

export interface DeskGradientSpec {
  readonly top: string
  readonly bottom: string
  readonly lipHighlight: string
  readonly seam: string
  readonly contactShadowCenter: string
  readonly contactShadowEdge: string
}

/** Exact room-matched desk gradients from panels.py (`DESK`), plus 'plain' matching today's wall + desk. */
export const DESK_GRADIENTS: Readonly<Record<CallRoomId, Readonly<Record<CallRoomTheme, DeskGradientSpec>>>> =
  Object.freeze({
    studio: Object.freeze({
      light: Object.freeze({
        top: '#d8b48e',
        bottom: '#b98e66',
        lipHighlight: 'rgba(255, 255, 255, 0.35)',
        seam: 'rgba(92, 66, 42, 0.24)',
        contactShadowCenter: 'rgba(30, 20, 10, 0.18)',
        contactShadowEdge: 'rgba(30, 20, 10, 0)',
      }),
      dark: Object.freeze({
        top: '#5d4638',
        bottom: '#33261f',
        lipHighlight: 'rgba(255, 240, 224, 0.16)',
        seam: 'rgba(10, 8, 6, 0.48)',
        contactShadowCenter: 'rgba(10, 6, 4, 0.36)',
        contactShadowEdge: 'rgba(10, 6, 4, 0)',
      }),
    }),
    library: Object.freeze({
      light: Object.freeze({
        top: '#b98a5f',
        bottom: '#8f643f',
        lipHighlight: 'rgba(255, 248, 238, 0.34)',
        seam: 'rgba(72, 48, 28, 0.28)',
        contactShadowCenter: 'rgba(30, 20, 10, 0.2)',
        contactShadowEdge: 'rgba(30, 20, 10, 0)',
      }),
      dark: Object.freeze({
        top: '#523829',
        bottom: '#2a1c15',
        lipHighlight: 'rgba(255, 232, 210, 0.14)',
        seam: 'rgba(8, 5, 4, 0.5)',
        contactShadowCenter: 'rgba(8, 5, 3, 0.38)',
        contactShadowEdge: 'rgba(8, 5, 3, 0)',
      }),
    }),
    city: Object.freeze({
      light: Object.freeze({
        top: '#e9e4dc',
        bottom: '#c9c2b7',
        lipHighlight: 'rgba(255, 255, 255, 0.5)',
        seam: 'rgba(98, 92, 84, 0.22)',
        contactShadowCenter: 'rgba(30, 24, 18, 0.15)',
        contactShadowEdge: 'rgba(30, 24, 18, 0)',
      }),
      dark: Object.freeze({
        top: '#3a3f4e',
        bottom: '#20242f',
        lipHighlight: 'rgba(216, 224, 240, 0.16)',
        seam: 'rgba(8, 10, 16, 0.48)',
        contactShadowCenter: 'rgba(6, 8, 14, 0.36)',
        contactShadowEdge: 'rgba(6, 8, 14, 0)',
      }),
    }),
    plain: Object.freeze({
      light: Object.freeze({
        top: '#DACBB8',
        bottom: '#BFAEA0',
        lipHighlight: 'rgba(246, 239, 228, 0.62)',
        seam: 'rgba(136, 118, 98, 0.28)',
        contactShadowCenter: 'rgba(72, 57, 42, 0.16)',
        contactShadowEdge: 'rgba(72, 57, 42, 0)',
      }),
      dark: Object.freeze({
        top: '#3A3532',
        bottom: '#23201F',
        lipHighlight: 'rgba(148, 139, 132, 0.24)',
        seam: 'rgba(8, 8, 10, 0.48)',
        contactShadowCenter: 'rgba(6, 6, 8, 0.34)',
        contactShadowEdge: 'rgba(6, 6, 8, 0)',
      }),
    }),
  })

export interface RoomPaletteMeta {
  readonly wallTop: string
  readonly wallBottom: string
  readonly skyTop: string
  readonly skyBottom: string
  readonly deskTop: string
  readonly deskBottom: string
}

export const CALL_ROOM_PALETTES: Readonly<Record<CallRoomId, Readonly<Record<CallRoomTheme, RoomPaletteMeta>>>> =
  Object.freeze({
    studio: Object.freeze({
      light: Object.freeze({
        wallTop: '#f6ecdd',
        wallBottom: '#ead9c3',
        skyTop: '#cfe6ee',
        skyBottom: '#f7f3e4',
        deskTop: '#d8b48e',
        deskBottom: '#b98e66',
      }),
      dark: Object.freeze({
        wallTop: '#2b2f3d',
        wallBottom: '#1d202b',
        skyTop: '#1b2547',
        skyBottom: '#3a3f63',
        deskTop: '#5d4638',
        deskBottom: '#33261f',
      }),
    }),
    library: Object.freeze({
      light: Object.freeze({
        wallTop: '#e9dac3',
        wallBottom: '#d9c3a3',
        skyTop: '#d8bd97',
        skyBottom: '#d8bd97',
        deskTop: '#b98a5f',
        deskBottom: '#8f643f',
      }),
      dark: Object.freeze({
        wallTop: '#2a2220',
        wallBottom: '#1c1716',
        skyTop: '#2b1f1a',
        skyBottom: '#2b1f1a',
        deskTop: '#523829',
        deskBottom: '#2a1c15',
      }),
    }),
    city: Object.freeze({
      light: Object.freeze({
        wallTop: '#eef1f2',
        wallBottom: '#dfe5e7',
        skyTop: '#a9d0e6',
        skyBottom: '#f6ead8',
        deskTop: '#e9e4dc',
        deskBottom: '#c9c2b7',
      }),
      dark: Object.freeze({
        wallTop: '#171c2c',
        wallBottom: '#10131d',
        skyTop: '#141b3c',
        skyBottom: '#59486f',
        deskTop: '#3a3f4e',
        deskBottom: '#20242f',
      }),
    }),
    plain: Object.freeze({
      light: Object.freeze({
        wallTop: '#F2EFEA',
        wallBottom: '#E2DDD5',
        skyTop: '#F2EFEA',
        skyBottom: '#E2DDD5',
        deskTop: '#DACBB8',
        deskBottom: '#BFAEA0',
      }),
      dark: Object.freeze({
        wallTop: '#242933',
        wallBottom: '#161A22',
        skyTop: '#242933',
        skyBottom: '#161A22',
        deskTop: '#3A3532',
        deskBottom: '#23201F',
      }),
    }),
  })

/** Reference UI control tokens from panels.py CSS used to verify >= 4.5:1 contrast across all 8 room variants. */
export const CALL_ROOM_UI_TOKENS: Readonly<
  Record<
    CallRoomTheme,
    {
      readonly fg: string
      readonly pillBg: string
      readonly talkBg: string
      readonly talkFg: string
      readonly endBg: string
      readonly endFg: string
    }
  >
> = Object.freeze({
  light: Object.freeze({
    fg: '#1c2a2c',
    pillBg: 'rgba(255, 255, 255, 0.94)',
    talkBg: '#22393d',
    talkFg: '#ffffff',
    endBg: '#c8383c',
    endFg: '#ffffff',
  }),
  dark: Object.freeze({
    fg: '#eef3f3',
    pillBg: 'rgba(27, 35, 39, 0.93)',
    talkBg: '#42666d',
    talkFg: '#ffffff',
    endBg: '#c8383c',
    endFg: '#ffffff',
  }),
})

// ---- Pure WCAG 2.1 contrast helpers ---------------------------------------------------------

export interface RgbaColor {
  readonly r: number
  readonly g: number
  readonly b: number
  readonly a: number
}

export function parseCssColor(input: string): RgbaColor {
  const s = input.trim()
  if (s.startsWith('#')) {
    const hex = s.slice(1)
    if (hex.length === 3) {
      return {
        r: parseInt(hex[0]! + hex[0]!, 16),
        g: parseInt(hex[1]! + hex[1]!, 16),
        b: parseInt(hex[2]! + hex[2]!, 16),
        a: 1,
      }
    }
    if (hex.length === 6) {
      return {
        r: parseInt(hex.slice(0, 2), 16),
        g: parseInt(hex.slice(2, 4), 16),
        b: parseInt(hex.slice(4, 6), 16),
        a: 1,
      }
    }
  }
  const match = /^rgba?\(\s*([0-9.]+)\s*,\s*([0-9.]+)\s*,\s*([0-9.]+)(?:\s*,\s*([0-9.]+))?\s*\)$/i.exec(s)
  if (match) {
    return {
      r: Math.max(0, Math.min(255, Number(match[1]))),
      g: Math.max(0, Math.min(255, Number(match[2]))),
      b: Math.max(0, Math.min(255, Number(match[3]))),
      a: match[4] === undefined ? 1 : Math.max(0, Math.min(1, Number(match[4]))),
    }
  }
  return { r: 0, g: 0, b: 0, a: 1 }
}

export function blendOverOpaque(fg: RgbaColor, bg: RgbaColor): RgbaColor {
  const a = Math.max(0, Math.min(1, fg.a))
  const inv = 1 - a
  return {
    r: Math.round(fg.r * a + bg.r * inv),
    g: Math.round(fg.g * a + bg.g * inv),
    b: Math.round(fg.b * a + bg.b * inv),
    a: 1,
  }
}

export function relativeLuminance(rgb: Pick<RgbaColor, 'r' | 'g' | 'b'>): number {
  const chan = (v: number): number => {
    const s = Math.max(0, Math.min(255, v)) / 255
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4)
  }
  return 0.2126 * chan(rgb.r) + 0.7152 * chan(rgb.g) + 0.0722 * chan(rgb.b)
}

export function contrastRatio(
  a: Pick<RgbaColor, 'r' | 'g' | 'b'>,
  b: Pick<RgbaColor, 'r' | 'g' | 'b'>,
): number {
  const la = relativeLuminance(a)
  const lb = relativeLuminance(b)
  const lighter = Math.max(la, lb)
  const darker = Math.min(la, lb)
  return (lighter + 0.05) / (darker + 0.05)
}

// ---- Deterministic PRNG (zero Math.random) --------------------------------------------------

interface SeededRng {
  next(): number
  uniform(min: number, max: number): number
  randint(min: number, max: number): number
  choice<T>(items: readonly T[]): T
}

function createSeededRng(seed: number): SeededRng {
  let state = (seed | 0) ^ 0x6d2b79f5
  const next = (): number => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  return {
    next,
    uniform(min: number, max: number): number {
      return min + (max - min) * next()
    },
    randint(min: number, max: number): number {
      return min + Math.floor(next() * (max - min + 1))
    },
    choice<T>(items: readonly T[]): T {
      return items[Math.floor(next() * items.length)]!
    },
  }
}

// ---- Aspect-preserving wide cover framing (ZERO stretch) ------------------------------------

export interface RoomCoverTransform {
  readonly width: number
  readonly height: number
  readonly scaleX: number
  readonly scaleY: number
  readonly offsetX: number
  readonly offsetY: number
  readonly visibleMinX: number
  readonly visibleMaxX: number
  readonly visibleMinY: number
  readonly visibleMaxY: number
  readonly blurPx: number
}

/**
 * Computes a strictly uniform (scaleX === scaleY) aspect-preserving cover transform from the
 * continuous wide room space (x in [-290, 710], y in [0, 545], centered at x=210) to any canvas
 * (narrow 420x545, desktop 640x545, expanded 1280x720, or ultra-wide).
 * Guarantees zero stretching and 100% canvas coverage with zero blank edges.
 */
export function computeRoomCoverTransform(
  canvasWidth: number,
  canvasHeight: number,
): RoomCoverTransform {
  const w = Number.isFinite(canvasWidth) && canvasWidth > 0 ? Math.round(canvasWidth) : 0
  const h = Number.isFinite(canvasHeight) && canvasHeight > 0 ? Math.round(canvasHeight) : 0
  if (w === 0 || h === 0) {
    return Object.freeze({
      width: w,
      height: h,
      scaleX: 0,
      scaleY: 0,
      offsetX: 0,
      offsetY: 0,
      visibleMinX: CALL_ROOM_CENTER_X,
      visibleMaxX: CALL_ROOM_CENTER_X,
      visibleMinY: 0,
      visibleMaxY: 0,
      blurPx: 0,
    })
  }

  // Uniform scale guarantees the 1000x545 wide room completely covers [0..w, 0..h] without stretching.
  const scale = Math.max(h / CALL_ROOM_BASE_HEIGHT, w / CALL_ROOM_WIDE_WIDTH)
  const offsetX = w * 0.5 - CALL_ROOM_CENTER_X * scale
  const offsetY = h * 0.5 - (CALL_ROOM_BASE_HEIGHT * 0.5) * scale
  const visibleMinX = (-offsetX / scale) + 0
  const visibleMaxX = ((w - offsetX) / scale) + 0
  const visibleMinY = (-offsetY / scale) + 0
  const visibleMaxY = ((h - offsetY) / scale) + 0
  const blurPx = Number((CALL_ROOM_BLUR_STD_DEV * Math.max(0.75, Math.min(2.4, scale))).toFixed(2))

  return Object.freeze({
    width: w,
    height: h,
    scaleX: scale,
    scaleY: scale,
    offsetX,
    offsetY,
    visibleMinX,
    visibleMaxX,
    visibleMinY,
    visibleMaxY,
    blurPx,
  })
}

// ---- Seated bust framing with sheetOpen shift (matches panels.py) ---------------------------

export interface CallRoomBox {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

export interface CallRoomManifestLike {
  readonly size: { readonly width: number; readonly height: number }
  readonly bbox: CallRoomBox
  readonly neutral: string
  readonly frames: Readonly<Record<string, { readonly src: string; readonly bbox?: CallRoomBox }>>
  readonly clips?: Readonly<Record<string, { readonly frames: readonly string[] }>>
  readonly face?: unknown
}

export interface CallRoomBustOptions {
  readonly hasLayeredFace?: boolean
  readonly centerOffsetRatio?: number
  readonly framing?: 'chest' | 'full'
  /** When true, raises the desk line (~0.55 of height) and scales bust to 0.72x so open bottom sheets never cover the face. */
  readonly sheetOpen?: boolean
}

export interface CallRoomBustPlan {
  readonly k: number
  readonly ox: number
  readonly oy: number
  readonly src: { readonly sx: number; readonly sy: number; readonly sw: number; readonly sh: number }
  readonly dst: { readonly x: number; readonly y: number; readonly w: number; readonly h: number }
  readonly width: number
  readonly height: number
  readonly deskTopY: number
  readonly deskHeight: number
  readonly headTopY: number
  readonly faceBottomApproxY: number
  readonly figureBottomY: number
  readonly panelCenterX: number
  readonly isBustPack: boolean
  readonly visibleBboxFraction: number
  readonly sheetOpen: boolean
  readonly bustScaleFactor: number
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min
  return Math.min(max, Math.max(min, value))
}

function validBox(box: CallRoomBox | undefined | null): box is CallRoomBox {
  return Boolean(
    box &&
      Number.isFinite(box.x) &&
      Number.isFinite(box.y) &&
      Number.isFinite(box.width) &&
      Number.isFinite(box.height) &&
      box.width > 0 &&
      box.height > 0,
  )
}

function manifestHasLayeredHeads(manifest: CallRoomManifestLike): boolean {
  const face = manifest.face
  if (!face || typeof face !== 'object' || Array.isArray(face)) return false
  const heads = (face as { heads?: unknown }).heads
  return Boolean(
    heads && typeof heads === 'object' && !Array.isArray(heads) && Object.keys(heads as object).length > 0,
  )
}

function isBustManifest(manifest: CallRoomManifestLike, hasLayeredFace?: boolean): boolean {
  if (hasLayeredFace === true || manifestHasLayeredHeads(manifest)) return true
  const clips = manifest.clips
  if (clips && Object.prototype.hasOwnProperty.call(clips, 'lift_foot')) return false
  const neutralFrame = manifest.frames?.[manifest.neutral]
  const neutralBox = validBox(neutralFrame?.bbox) ? neutralFrame!.bbox! : manifest.bbox
  if (!validBox(neutralBox)) return true
  return neutralBox.width / neutralBox.height >= 0.78
}

/**
 * Computes ONE fixed, deterministic seated-bust plan for a companion inside a call room.
 * - `sheetOpen === false`: matches COMP-1 seated bust framing (desk at ~74% / 404 of 545, scale 1.0).
 * - `sheetOpen === true`: shifts desk line to ~55% (300 of 545) and scales bust by 0.72x so the
 *   companion's face and chin stay cleanly visible above an open bottom menu or question sheet.
 */
export function computeCallRoomBustPlan(
  manifest: CallRoomManifestLike,
  canvasWidth: number,
  canvasHeight: number,
  options: CallRoomBustOptions = {},
): CallRoomBustPlan {
  const safeW = Number.isFinite(canvasWidth) && canvasWidth > 0 ? Math.round(canvasWidth) : 0
  const safeH = Number.isFinite(canvasHeight) && canvasHeight > 0 ? Math.round(canvasHeight) : 0
  const sheetOpen = options.sheetOpen === true
  const bustScaleFactor = sheetOpen ? CALL_ROOM_SHEET_BUST_SCALE : 1

  const baseDeskTopY = Math.round(safeH * CALL_ROOM_DEFAULT_DESK_TOP_RATIO)
  const deskTopY = sheetOpen ? Math.round(safeH * CALL_ROOM_SHEET_DESK_TOP_RATIO) : baseDeskTopY
  const deskHeight = Math.max(0, safeH - deskTopY)
  const headTopTargetY = Math.round(safeH * CALL_ROOM_HEAD_TOP_RATIO)

  const frameW = Number.isFinite(manifest?.size?.width) && manifest.size.width > 0 ? manifest.size.width : 1
  const frameH = Number.isFinite(manifest?.size?.height) && manifest.size.height > 0 ? manifest.size.height : 1
  const bbox: CallRoomBox = validBox(manifest?.bbox)
    ? manifest.bbox
    : { x: 0, y: 0, width: frameW, height: frameH }
  const neutralFrame = manifest?.frames?.[manifest.neutral]
  const neutralBox: CallRoomBox = validBox(neutralFrame?.bbox) ? neutralFrame!.bbox! : bbox

  const isBustPack = isBustManifest(manifest, options.hasLayeredFace)
  const visibleBboxFraction =
    options.framing === 'full'
      ? CALL_ROOM_BUST_VISIBLE_FRACTION
      : isBustPack
        ? CALL_ROOM_BUST_VISIBLE_FRACTION
        : CALL_ROOM_FULLBODY_VISIBLE_FRACTION

  const visibleSrcH = Math.max(1, bbox.height * visibleBboxFraction)
  const baseTargetVisibleH = Math.max(1, baseDeskTopY - headTopTargetY)

  const kByHeight = safeH > 0 ? baseTargetVisibleH / visibleSrcH : 0
  const kByNeutralWidth = safeW > 0 ? (safeW * 0.98) / Math.max(1, neutralBox.width) : 0
  const kByUnionWidth = safeW > 0 ? (safeW * 1.24) / Math.max(1, bbox.width) : 0
  const kBase = Math.max(0, Math.min(kByHeight, kByNeutralWidth, kByUnionWidth))
  const k = kBase * bustScaleFactor

  let oy: number
  if (sheetOpen) {
    const sheetHeadTargetY = Math.round(safeH * 0.095)
    const rawOy = sheetHeadTargetY - bbox.y * k
    const rawVisibleBottom = rawOy + (bbox.y + visibleSrcH) * k
    // Keep the figure's visible crop tucked behind the raised desk (hiding lower tail/legs) while never clipping the head.
    if (rawVisibleBottom < deskTopY && safeH > 0) {
      const anchoredOy = deskTopY - (bbox.y + visibleSrcH) * k
      const maxTopOy = Math.round(safeH * 0.04) - bbox.y * k
      oy = Math.max(maxTopOy, anchoredOy)
    } else {
      oy = rawOy
    }
  } else {
    oy = kBase < kByHeight ? deskTopY - (bbox.y + visibleSrcH) * k : headTopTargetY - bbox.y * k
  }

  const offsetRatio = clamp(
    options.centerOffsetRatio ?? 0,
    -CALL_ROOM_MAX_CENTER_OFFSET,
    CALL_ROOM_MAX_CENTER_OFFSET,
  )
  const panelCenterX = Math.round(safeW * (0.5 + offsetRatio))
  const bboxCenterX = bbox.x + bbox.width * 0.5
  const ox = panelCenterX - bboxCenterX * k

  const src = Object.freeze({ sx: 0, sy: 0, sw: frameW, sh: frameH })
  const dst = Object.freeze({ x: ox, y: oy, w: frameW * k, h: frameH * k })
  const headTopY = oy + bbox.y * k
  const figureBottomY = oy + (bbox.y + bbox.height) * k
  // Conservative chin estimate: top ~52% of visible bust height covers head + chin across all stock & owner packs.
  const faceBottomApproxY = headTopY + visibleSrcH * k * 0.52

  return Object.freeze({
    k,
    ox,
    oy,
    src,
    dst,
    width: safeW,
    height: safeH,
    deskTopY,
    deskHeight,
    headTopY,
    faceBottomApproxY,
    figureBottomY,
    panelCenterX,
    isBustPack,
    visibleBboxFraction,
    sheetOpen,
    bustScaleFactor,
  })
}

// ---- Canvas 2D room art primitives (exact panels.py fidelity + wide side wings) -------------

function fillRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  rx: number,
): void {
  if (w <= 0 || h <= 0) return
  const r = Math.max(0, Math.min(rx, w / 2, h / 2))
  if (r <= 0) {
    ctx.fillRect(x, y, w, h)
    return
  }
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.lineTo(x + w - r, y)
  ctx.quadraticCurveTo(x + w, y, x + w, y + r)
  ctx.lineTo(x + w, y + h - r)
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h)
  ctx.lineTo(x + r, y + h)
  ctx.quadraticCurveTo(x, y + h, x, y + h - r)
  ctx.lineTo(x, y + r)
  ctx.quadraticCurveTo(x, y, x + r, y)
  ctx.closePath()
  ctx.fill()
}

function drawBooks(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  seed: number,
  pal: readonly string[],
): void {
  const rng = createSeededRng(seed)
  let cx = x
  const widths = [7, 9, 11, 13] as const
  while (cx < x + w - 5) {
    const bw = rng.choice(widths)
    const bh = h * rng.uniform(0.66, 0.94)
    if (rng.next() < 0.13) {
      cx += bw
      continue
    }
    ctx.fillStyle = rng.choice(pal)
    fillRoundedRect(ctx, cx, Math.round(y + h - bh), bw - 1, Math.round(bh), 1.5)
    cx += bw
  }
}

const PLANT_LEAVES: readonly (readonly [number, number])[] = Object.freeze([
  [-46, 62],
  [-30, 96],
  [-8, 118],
  [18, 108],
  [40, 84],
  [52, 50],
  [-56, 34],
])

function drawPlant(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  leafColors: readonly string[],
  potColor: string,
): void {
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(scale, scale)
  for (let i = 0; i < PLANT_LEAVES.length; i++) {
    const [a, b] = PLANT_LEAVES[i]!
    ctx.beginPath()
    ctx.moveTo(0, 0)
    ctx.bezierCurveTo(a * 0.3, -b * 0.5, a * 0.9, -b * 0.75, a, -b)
    ctx.bezierCurveTo(a * 0.55, -b * 0.9, a * 0.05, -b * 0.5, 0, 0)
    ctx.closePath()
    ctx.fillStyle = leafColors[i % leafColors.length]!
    ctx.fill()
  }
  ctx.beginPath()
  ctx.moveTo(-24, -4)
  ctx.lineTo(24, -4)
  ctx.lineTo(18, 42)
  ctx.lineTo(-18, 42)
  ctx.closePath()
  ctx.fillStyle = potColor
  ctx.fill()
  ctx.restore()
}

function drawRadialGlow(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  night: boolean,
  alphaScale = 1,
): void {
  ctx.save()
  ctx.globalAlpha = alphaScale
  const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r)
  g.addColorStop(0, night ? 'rgba(255, 183, 101, 0.5)' : 'rgba(255, 244, 216, 0.55)')
  g.addColorStop(1, 'rgba(255, 183, 101, 0)')
  ctx.fillStyle = g
  ctx.beginPath()
  ctx.arc(cx, cy, r, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}

function drawStudioRoom(ctx: CanvasRenderingContext2D, night: boolean): void {
  const [w1, w2] = night ? ['#2b2f3d', '#1d202b'] : ['#f6ecdd', '#ead9c3']
  const [sky1, sky2] = night ? ['#1b2547', '#3a3f63'] : ['#cfe6ee', '#f7f3e4']
  const fr = night ? '#4a4350' : '#ffffff'
  const pal = night
    ? ['#6d4c48', '#3e5d63', '#7a6a4f', '#54506a']
    : ['#c98b6b', '#6f9a98', '#d9b779', '#a9a3bf', '#e6d8c4']
  const wood = night ? '#5a4438' : '#c49a72'
  const foliage = night ? '#23344a' : '#a9c7a5'

  // Full wide studio wall
  const wallGrad = ctx.createLinearGradient(0, 0, 0, CALL_ROOM_BASE_HEIGHT)
  wallGrad.addColorStop(0, w1)
  wallGrad.addColorStop(1, w2)
  ctx.fillStyle = wallGrad
  ctx.fillRect(CALL_ROOM_MIN_X - 24, -24, CALL_ROOM_WIDE_WIDTH + 48, CALL_ROOM_BASE_HEIGHT + 48)

  // Right window (exact panels.py coordinates + right-wing continuation for wide 16:9 stages)
  const drawWindow = (wx: number, wy: number, ww: number, wh: number) => {
    ctx.fillStyle = fr
    fillRoundedRect(ctx, wx, wy, ww, wh, 6)
    const skyGrad = ctx.createLinearGradient(0, wy + 8, 0, wy + wh - 8)
    skyGrad.addColorStop(0, sky1)
    skyGrad.addColorStop(1, sky2)
    ctx.fillStyle = skyGrad
    ctx.fillRect(wx + 8, wy + 8, ww - 16, wh - 16)

    // Soft tree canopy silhouette outside window
    ctx.save()
    ctx.beginPath()
    ctx.rect(wx + 8, wy + 8, ww - 16, wh - 16)
    ctx.clip()
    ctx.globalAlpha = 0.9
    ctx.fillStyle = foliage
    for (const [dx, dy, rad] of [
      [34, 234, 34],
      [76, 218, 44],
      [124, 232, 40],
    ] as const) {
      ctx.beginPath()
      ctx.arc(wx + dx, wy + dy, rad, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.restore()

    // Wall cutout & window sill
    ctx.fillStyle = w2
    ctx.fillRect(wx + 8, wy + wh - 8, ww - 16, 20)
    ctx.fillStyle = fr
    fillRoundedRect(ctx, wx - 8, wy + wh - 10, ww + 16, 10, 3)

    // Mullions
    ctx.fillStyle = fr
    ctx.fillRect(wx + Math.round(ww * 0.467), wy + 8, 6, wh - 16)
    ctx.fillRect(wx + 8, wy + 110, ww - 16, 6)
  }

  drawWindow(296, 66, 150, 250)
  // Quiet second studio window pane in the expanded right wing (visible only on wide stages)
  drawWindow(478, 66, 150, 250)

  // Left floating shelves extending continuously into the left wing (quiet center x in [110, 290] untouched)
  ctx.fillStyle = wood
  fillRoundedRect(ctx, -236, 176, 342, 8, 2)
  fillRoundedRect(ctx, -236, 268, 342, 8, 2)

  // Core panels.py books + left-wing books for expanded view
  drawBooks(ctx, -214, 124, 198, 52, 31, pal)
  drawBooks(ctx, 2, 124, 62, 52, 3, pal)
  drawBooks(ctx, -206, 216, 204, 52, 38, pal)
  drawBooks(ctx, 22, 216, 78, 52, 8, pal)

  // Matte clay ceramic orb on upper left shelf
  ctx.fillStyle = pal[0]!
  ctx.beginPath()
  ctx.arc(86, 160, 16, 0, Math.PI * 2)
  ctx.fill()

  // Potted studio plants (core left + calm expanded-view wing accent)
  const leafCols = night ? ['#35564b', '#2b463f'] : ['#6f9d78', '#89b48c', '#5d8a69']
  const potCol = night ? '#7a4c3d' : '#cf8463'
  drawPlant(ctx, 58, 372, 1.0, leafCols, potCol)
  drawPlant(ctx, -188, 378, 0.92, leafCols, potCol)

  // Warm lamp glow at night / soft feather-faded sunlight pools by day (zero hard vertical edges on wide stages)
  if (night) {
    drawRadialGlow(ctx, 60, 110, 150, true, 1)
    drawRadialGlow(ctx, 352, 372, 130, true, 0.5)
    drawRadialGlow(ctx, 560, 350, 130, true, 0.4)
  } else {
    const drawSoftSunPool = (cx: number, cy: number, rx: number, ry: number, peakAlpha: number) => {
      ctx.save()
      ctx.translate(cx, cy)
      ctx.scale(1, ry / rx)
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx)
      g.addColorStop(0, `rgba(255, 253, 246, ${peakAlpha})`)
      g.addColorStop(0.5, `rgba(255, 253, 246, ${(peakAlpha * 0.45).toFixed(3)})`)
      g.addColorStop(1, 'rgba(255, 253, 246, 0)')
      ctx.fillStyle = g
      ctx.beginPath()
      ctx.arc(0, 0, rx, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()
    }
    drawSoftSunPool(334, 412, 168, 136, 0.22)
    drawSoftSunPool(532, 410, 152, 128, 0.14)
  }
}

function drawLibraryRoom(ctx: CanvasRenderingContext2D, night: boolean): void {
  const wood = night ? '#4a352a' : '#b98d63'
  const back = night ? '#2b1f1a' : '#d8bd97'
  const pal = night
    ? ['#6b3b35', '#2f4b4d', '#70592f', '#3b3f58', '#57453b']
    : ['#b7654d', '#4f7f80', '#cfa24f', '#6d7297', '#e9dcc5', '#8c9f74']

  ctx.fillStyle = back
  ctx.fillRect(CALL_ROOM_MIN_X - 24, -24, CALL_ROOM_WIDE_WIDTH + 48, CALL_ROOM_BASE_HEIGHT + 48)

  const rowYs = [-6, 78, 162, 246, 330] as const
  for (let i = 0; i < rowYs.length; i++) {
    const y = rowYs[i]!
    // Left wing, core panels.py bookcase, and right wing
    drawBooks(ctx, -278, y + 10, 272, 66, 40 + i, pal)
    drawBooks(ctx, 6, y + 10, 408, 66, 20 + i, pal)
    drawBooks(ctx, 424, y + 10, 274, 66, 60 + i, pal)
    ctx.fillStyle = wood
    ctx.fillRect(CALL_ROOM_MIN_X - 24, y + 76, CALL_ROOM_WIDE_WIDTH + 48, 9)
  }

  // Vertical bookcase dividers across the wide wall
  ctx.fillStyle = wood
  for (const x of [-284, -144, -4, 132, 272, 414, 554, 694]) {
    ctx.fillRect(x, -24, 10, 444)
  }

  // Soft atmospheric veil so shelves read calmly behind the companion
  ctx.save()
  ctx.globalAlpha = night ? 0.28 : 0.34
  ctx.fillStyle = night ? '#1c1512' : '#f3e6d2'
  ctx.fillRect(CALL_ROOM_MIN_X - 24, -24, CALL_ROOM_WIDE_WIDTH + 48, CALL_ROOM_BASE_HEIGHT + 48)
  ctx.restore()

  // Warm library side lamp glows
  drawRadialGlow(ctx, 60, 230, 170, night, 1)
  drawRadialGlow(ctx, 366, 230, 170, night, 1)
  drawRadialGlow(ctx, -190, 230, 160, night, 0.7)
  drawRadialGlow(ctx, 600, 230, 160, night, 0.7)
}

function drawCityRoom(ctx: CanvasRenderingContext2D, night: boolean): void {
  const [sky1, sky2] = night ? ['#141b3c', '#59486f'] : ['#a9d0e6', '#f6ead8']
  const skyGrad = ctx.createLinearGradient(0, 0, 0, CALL_ROOM_BASE_HEIGHT)
  skyGrad.addColorStop(0, sky1)
  skyGrad.addColorStop(1, sky2)
  ctx.fillStyle = skyGrad
  ctx.fillRect(CALL_ROOM_MIN_X - 24, -24, CALL_ROOM_WIDE_WIDTH + 48, CALL_ROOM_BASE_HEIGHT + 48)

  // Deterministic two-layer skyline spanning the full wide window wall
  const rng = createSeededRng(5)
  const layers: readonly (readonly [string, number])[] = night
    ? [
        ['#343a66', 230],
        ['#22284a', 290],
      ]
    : [
        ['#b9cdd6', 230],
        ['#90aebb', 290],
      ]

  const winColor = night ? '#ffd58a' : '#ffffff'
  const winAlpha = night ? 0.75 : 0.4
  const winProb = night ? 0.36 : 0.2

  for (const [color, baseY] of layers) {
    let x = CALL_ROOM_MIN_X - 10
    while (x < CALL_ROOM_MAX_X + 10) {
      const bw = rng.randint(26, 52)
      const bh = rng.randint(40, 150)
      const topY = baseY - bh + 80
      ctx.fillStyle = color
      fillRoundedRect(ctx, x, topY, bw, bh + 160, 2)

      ctx.save()
      ctx.globalAlpha = winAlpha
      ctx.fillStyle = winColor
      for (let wy = Math.floor(baseY - bh + 90); wy < Math.floor(baseY + 130); wy += 13) {
        for (let wx = x + 5; wx < x + bw - 5; wx += 9) {
          if (rng.next() < winProb) {
            ctx.fillRect(wx, wy, 4, 6)
          }
        }
      }
      ctx.restore()
      x += bw + rng.randint(1, 7)
    }
  }

  // Panoramic window mullions & sill
  const frameColor = night ? '#2a2f3d' : '#ffffff'
  ctx.fillStyle = frameColor
  for (const x of [-282, -142, -2, 136, 276, 414, 554, 694]) {
    ctx.fillRect(x, -24, 9, 444)
  }
  ctx.fillRect(CALL_ROOM_MIN_X - 24, -24, CALL_ROOM_WIDE_WIDTH + 48, 50)
  ctx.fillRect(CALL_ROOM_MIN_X - 24, 366, CALL_ROOM_WIDE_WIDTH + 48, 60)

  // Corner potted plant on the right sill (+ quiet left-wing plant on wide stages)
  const leafCols = night ? ['#2c4a44', '#243d3a'] : ['#6f9d78', '#89b48c']
  const potCol = night ? '#3c4252' : '#c9d2d4'
  drawPlant(ctx, 392, 392, 0.95, leafCols, potCol)
  drawPlant(ctx, -196, 392, 0.9, leafCols, potCol)
}

function drawPlainRoomDirect(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  theme: CallRoomTheme,
): void {
  const pal = CALL_ROOM_PALETTES.plain[theme]
  const wallGrad = ctx.createLinearGradient(0, 0, 0, h)
  wallGrad.addColorStop(0, pal.wallTop)
  wallGrad.addColorStop(1, pal.wallBottom)
  ctx.fillStyle = wallGrad
  ctx.fillRect(0, 0, w, h)

  const washRadius = Math.max(w, h) * 0.62
  const washGrad = ctx.createRadialGradient(w * 0.5, h * 0.34, 0, w * 0.5, h * 0.34, washRadius)
  if (theme === 'dark') {
    washGrad.addColorStop(0, 'rgba(64, 72, 88, 0.34)')
    washGrad.addColorStop(0.55, 'rgba(54, 61, 76, 0.14)')
    washGrad.addColorStop(1, 'rgba(54, 61, 76, 0)')
  } else {
    washGrad.addColorStop(0, 'rgba(251, 249, 246, 0.44)')
    washGrad.addColorStop(0.55, 'rgba(249, 247, 243, 0.18)')
    washGrad.addColorStop(1, 'rgba(249, 247, 243, 0)')
  }
  ctx.fillStyle = washGrad
  ctx.fillRect(0, 0, w, h)

  const outerR = Math.hypot(w * 0.55, h * 0.55)
  const vigGrad = ctx.createRadialGradient(w * 0.5, h * 0.44, outerR * 0.5, w * 0.5, h * 0.44, outerR)
  vigGrad.addColorStop(0, 'rgba(0, 0, 0, 0)')
  vigGrad.addColorStop(1, theme === 'dark' ? 'rgba(6, 8, 12, 0.22)' : 'rgba(154, 142, 128, 0.08)')
  ctx.fillStyle = vigGrad
  ctx.fillRect(0, 0, w, h)
}

/**
 * Paints the static, softly blurred, aspect-preserving cover-cropped call room backdrop.
 * Purely deterministic: takes no time argument and uses no Math.random() -> 0 rest pixel diff.
 */
export function paintCallRoomBackdrop(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  room: CallRoomId,
  theme: CallRoomTheme,
): void {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return
  const w = Math.round(width)
  const h = Math.round(height)
  const activeRoom = normalizeCallRoom(room)
  const activeTheme: CallRoomTheme = theme === 'dark' ? 'dark' : 'light'

  ctx.save()
  try {
    if (activeRoom === 'plain') {
      drawPlainRoomDirect(ctx, w, h, activeTheme)
      return
    }

    const night = activeTheme === 'dark'
    const tx = computeRoomCoverTransform(w, h)

    // Pre-fill opaque base tone without blur so soft blur at the canvas perimeter never leaks transparency.
    const basePal = CALL_ROOM_PALETTES[activeRoom][activeTheme]
    const baseGrad = ctx.createLinearGradient(0, 0, 0, h)
    baseGrad.addColorStop(0, activeRoom === 'city' ? basePal.skyTop : basePal.wallTop)
    baseGrad.addColorStop(1, activeRoom === 'city' ? basePal.skyBottom : basePal.wallBottom)
    ctx.fillStyle = baseGrad
    ctx.fillRect(0, 0, w, h)

    // Render room art in uniform wide cover space with panels.py's soft blur (stdDeviation=2.2).
    ctx.save()
    try {
      const ctxWithFilter = ctx as CanvasRenderingContext2D & { filter?: string }
      if ('filter' in ctxWithFilter && tx.blurPx > 0) {
        ctxWithFilter.filter = `blur(${tx.blurPx}px)`
      }
      ctx.translate(tx.offsetX, tx.offsetY)
      ctx.scale(tx.scaleX, tx.scaleY)
      if (activeRoom === 'studio') drawStudioRoom(ctx, night)
      else if (activeRoom === 'library') drawLibraryRoom(ctx, night)
      else drawCityRoom(ctx, night)
    } finally {
      const ctxWithFilter = ctx as CanvasRenderingContext2D & { filter?: string }
      if ('filter' in ctxWithFilter) ctxWithFilter.filter = 'none'
      ctx.restore()
    }

    // Subtle top scrim from panels.py (.sc) keeping top bar controls crisp without muddying the head area.
    const scrimH = Math.max(24, Math.round(h * (80 / CALL_ROOM_BASE_HEIGHT)))
    const scrimGrad = ctx.createLinearGradient(0, 0, 0, scrimH)
    scrimGrad.addColorStop(0, night ? 'rgba(10, 12, 16, 0.24)' : 'rgba(20, 20, 20, 0.16)')
    scrimGrad.addColorStop(1, 'rgba(20, 20, 20, 0)')
    ctx.fillStyle = scrimGrad
    ctx.fillRect(0, 0, w, scrimH)
  } finally {
    ctx.restore()
  }
}

/**
 * Paints the opaque room-matched foreground desk surface overlapping the lower bust (y >= deskTopY).
 * Never bleeds above deskTopY and uses exact panels.py DESK gradients for each room x theme.
 */
export function paintCallRoomDesk(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  room: CallRoomId,
  theme: CallRoomTheme,
  deskTopY?: number,
  centerX?: number,
): void {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return
  const w = Math.round(width)
  const h = Math.round(height)
  const topY =
    typeof deskTopY === 'number' && Number.isFinite(deskTopY)
      ? Math.max(0, Math.min(h, Math.round(deskTopY)))
      : Math.round(h * CALL_ROOM_DEFAULT_DESK_TOP_RATIO)
  const deskHeight = h - topY
  if (deskHeight <= 0) return

  const activeRoom = normalizeCallRoom(room)
  const activeTheme: CallRoomTheme = theme === 'dark' ? 'dark' : 'light'
  const spec = DESK_GRADIENTS[activeRoom][activeTheme]
  const cx = typeof centerX === 'number' && Number.isFinite(centerX) ? clamp(centerX, 0, w) : w * 0.5

  ctx.save()
  try {
    // 1. Opaque room-matched desk gradient
    const deskGrad = ctx.createLinearGradient(0, topY, 0, h)
    deskGrad.addColorStop(0, spec.top)
    deskGrad.addColorStop(1, spec.bottom)
    ctx.fillStyle = deskGrad
    ctx.fillRect(0, topY, w, deskHeight)

    // 2. Subtle top-lip highlight matching panels.py .dk rim
    const lipH = Math.max(1, Math.round(h * 0.004))
    ctx.fillStyle = spec.lipHighlight
    ctx.fillRect(0, topY + 1, w, Math.min(lipH, Math.max(0, deskHeight - 1)))

    // 3. Soft grounded contact shadow beneath seated companion (strictly clipped to y >= topY)
    ctx.save()
    ctx.beginPath()
    ctx.rect(0, topY, w, deskHeight)
    ctx.clip()
    const rx = Math.max(12, w * 0.34)
    const ry = Math.max(6, h * 0.032)
    const sy = topY + Math.max(2, ry * 0.55)
    ctx.translate(cx, sy)
    ctx.scale(1, ry / rx)
    const shGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, rx)
    shGrad.addColorStop(0, spec.contactShadowCenter)
    shGrad.addColorStop(1, spec.contactShadowEdge)
    ctx.fillStyle = shGrad
    ctx.beginPath()
    ctx.arc(0, 0, rx, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()

    // 4. Crisp 1px horizon seam at topY
    ctx.fillStyle = spec.seam
    ctx.fillRect(0, topY, w, 1)
  } finally {
    ctx.restore()
  }
}

// ---- Static Offscreen Canvas Cache (single drawImage blit per frame) ------------------------

export interface OffscreenCanvasLike {
  width: number
  height: number
  getContext(type: '2d'): CanvasRenderingContext2D | null
}

export type OffscreenCanvasFactory = (width: number, height: number) => OffscreenCanvasLike | null

function defaultCanvasFactory(width: number, height: number): OffscreenCanvasLike | null {
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') return null
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return canvas
}

/**
 * Bounded offscreen backdrop cache keyed by (room, theme, width, height).
 * Renders each static blurred room once so animation frames blit with a single drawImage call
 * (0 rest pixel diff, 0 blur cost per frame, zero flicker).
 */
export class CallRoomBackdropCache {
  private readonly entries = new Map<string, OffscreenCanvasLike>()
  private readonly maxEntries: number
  private readonly createCanvas: OffscreenCanvasFactory
  private renderCount = 0
  private blitCount = 0

  constructor(options: { maxEntries?: number; createCanvas?: OffscreenCanvasFactory } = {}) {
    this.maxEntries = Math.max(1, Math.floor(options.maxEntries ?? 4))
    this.createCanvas = options.createCanvas ?? defaultCanvasFactory
  }

  getStats(): { readonly renders: number; readonly blits: number; readonly cachedKeys: number } {
    return { renders: this.renderCount, blits: this.blitCount, cachedKeys: this.entries.size }
  }

  getOrRender(
    room: CallRoomId,
    theme: CallRoomTheme,
    width: number,
    height: number,
  ): OffscreenCanvasLike | null {
    if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return null
    const w = Math.round(width)
    const h = Math.round(height)
    const activeRoom = normalizeCallRoom(room)
    const activeTheme: CallRoomTheme = theme === 'dark' ? 'dark' : 'light'
    const key = `${activeRoom}:${activeTheme}:${w}x${h}`
    const hit = this.entries.get(key)
    if (hit) {
      // Refresh LRU ordering
      this.entries.delete(key)
      this.entries.set(key, hit)
      return hit
    }
    const offscreen = this.createCanvas(w, h)
    if (!offscreen) return null
    if (offscreen.width !== w) offscreen.width = w
    if (offscreen.height !== h) offscreen.height = h
    const offCtx = offscreen.getContext('2d')
    if (!offCtx) return null
    paintCallRoomBackdrop(offCtx, w, h, activeRoom, activeTheme)
    this.renderCount++
    if (this.entries.size >= this.maxEntries) {
      const oldestKey = this.entries.keys().next().value
      if (oldestKey !== undefined) this.entries.delete(oldestKey)
    }
    this.entries.set(key, offscreen)
    return offscreen
  }

  draw(
    ctx: CanvasRenderingContext2D,
    room: CallRoomId,
    theme: CallRoomTheme,
    width: number,
    height: number,
  ): void {
    const cached = this.getOrRender(room, theme, width, height)
    if (cached) {
      ctx.drawImage(cached as unknown as CanvasImageSource, 0, 0)
      this.blitCount++
      return
    }
    paintCallRoomBackdrop(ctx, width, height, room, theme)
    this.renderCount++
  }

  clear(): void {
    this.entries.clear()
  }
}
