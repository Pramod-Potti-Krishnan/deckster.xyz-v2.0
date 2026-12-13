// F-N4: Steady Clay Setting — Seated Behind Desk/Table (CA2-228; CHIEF-UX 8bd5736a76).
// Pure, import-free, zero-console, zero-React static clay studio backdrop and foreground desk painter.
// Takes no time argument, no randomness, and no animation state: consecutive rest frames are bit-identical (0 pixel diff).

export const AVATAR_CLAY_SETTING_FLAG = 'NEXT_PUBLIC_STUDIO_AVATAR_CLAY_SETTING_ENABLED'

/** Build-time literal check so Next.js can inline the default-OFF flag into client bundles. */
export const AVATAR_CLAY_SETTING_ENABLED =
  typeof process !== 'undefined' &&
  process.env.NEXT_PUBLIC_STUDIO_AVATAR_CLAY_SETTING_ENABLED === 'true'

/** Default-OFF gate: only the exact string "true" enables F-N4. */
export function avatarClaySettingOn(
  env?: Readonly<Record<string, string | undefined>> | null,
): boolean {
  if (env === null) return false
  const target = env ?? (typeof process !== 'undefined' ? process.env : undefined)
  return target?.[AVATAR_CLAY_SETTING_FLAG] === 'true'
}

export type ClaySettingTheme = 'light' | 'dark'

export interface ClaySettingPalette {
  readonly wallTop: string
  readonly wallBottom: string
  readonly wallHorizon: string
  readonly wallHorizonSeam: string
  readonly archWash: string
  readonly archWashFade: string
  readonly shelfFill: string
  readonly shelfHighlight: string
  readonly shelfShadow: string
  readonly vesselLeft: string
  readonly vesselRight: string
  readonly deskTop: string
  readonly deskSheen: string
  readonly deskLipHighlight: string
  readonly deskFrontEdge: string
  readonly deskFrontDeep: string
  readonly deskSeam: string
  readonly contactShadow: string
  readonly vignetteEdge: string
}

export const CLAY_SETTING_PALETTES: Readonly<Record<ClaySettingTheme, ClaySettingPalette>> =
  Object.freeze({
    light: Object.freeze({
      wallTop: '#EFE9DF',
      wallBottom: '#DFD6C7',
      wallHorizon: '#D9CFC0',
      wallHorizonSeam: 'rgba(155, 139, 118, 0.24)',
      archWash: '#F7F3EC',
      archWashFade: 'rgba(247, 243, 236, 0)',
      shelfFill: '#D5C9B8',
      shelfHighlight: 'rgba(255, 251, 244, 0.55)',
      shelfShadow: 'rgba(116, 98, 78, 0.14)',
      vesselLeft: '#CFC1AE',
      vesselRight: '#C8B9A6',
      deskTop: '#C7A98B',
      deskSheen: '#D4B99C',
      deskLipHighlight: 'rgba(246, 235, 220, 0.48)',
      deskFrontEdge: '#AE8E6F',
      deskFrontDeep: '#9D7E60',
      deskSeam: 'rgba(92, 70, 49, 0.22)',
      contactShadow: 'rgba(62, 46, 33, 0.14)',
      vignetteEdge: 'rgba(116, 98, 78, 0.08)',
    }),
    dark: Object.freeze({
      wallTop: '#1D212C',
      wallBottom: '#141720',
      wallHorizon: '#171B25',
      wallHorizonSeam: 'rgba(255, 255, 255, 0.05)',
      archWash: '#262B38',
      archWashFade: 'rgba(38, 43, 56, 0)',
      shelfFill: '#2C3241',
      shelfHighlight: 'rgba(255, 255, 255, 0.07)',
      shelfShadow: 'rgba(0, 0, 0, 0.24)',
      vesselLeft: '#252B39',
      vesselRight: '#292F3E',
      deskTop: '#3A312C',
      deskSheen: '#4A3F39',
      deskLipHighlight: 'rgba(255, 244, 234, 0.12)',
      deskFrontEdge: '#2B2420',
      deskFrontDeep: '#211B18',
      deskSeam: 'rgba(0, 0, 0, 0.34)',
      contactShadow: 'rgba(0, 0, 0, 0.28)',
      vignetteEdge: 'rgba(6, 8, 12, 0.22)',
    }),
  })

export interface ClaySettingRect {
  readonly x: number
  readonly y: number
  readonly w: number
  readonly h: number
  readonly radius: number
}

export interface ClaySettingEllipse {
  readonly cx: number
  readonly cy: number
  readonly rx: number
  readonly ry: number
}

export interface ClaySettingLayout {
  readonly width: number
  readonly height: number
  readonly deskTopY: number
  readonly deskHeight: number
  readonly deskLipHeight: number
  readonly figureBottomY: number
  readonly wallSplitY: number
  readonly archRect: ClaySettingRect
  readonly shelfRect: ClaySettingRect
  readonly shadowEllipse: ClaySettingEllipse
}

/**
 * Deterministic studio framing geometry for any canvas (width, height).
 * The lower 22% forms the seated desk foreground (deskTopY at 78% of frame height, per AV-G4.1),
 * and figureBottomY extends cleanly behind deskTopY so the seated mid-chest figure tucks
 * naturally behind the table edge.
 */
export function computeClaySettingLayout(width: number, height: number): ClaySettingLayout {
  const safeW = Number.isFinite(width) && width > 0 ? Math.round(width) : 0
  const safeH = Number.isFinite(height) && height > 0 ? Math.round(height) : 0

  const deskTopY = Math.round(safeH * 0.78)
  const deskHeight = Math.max(0, safeH - deskTopY)
  const deskLipHeight = Math.max(4, Math.round(safeH * 0.025))
  const tuck = safeH > 0 ? Math.max(2, Math.round(safeH * 0.04)) : 0
  const figureBottomY = deskTopY + tuck
  const wallSplitY = Math.round(safeH * 0.72)

  const archX = Math.round(safeW * 0.18)
  const archY = Math.round(safeH * 0.08)
  const archW = Math.max(0, Math.round(safeW * 0.64))
  const archH = Math.max(0, wallSplitY - archY)
  const archRadius = Math.round(archW * 0.5)

  const shelfX = Math.round(safeW * 0.08)
  const shelfY = Math.round(safeH * 0.56)
  const shelfW = Math.max(0, Math.round(safeW * 0.84))
  const shelfH = Math.max(4, Math.round(safeH * 0.035))
  const shelfRadius = Math.max(2, Math.round(shelfH * 0.45))

  const shadowEllipse: ClaySettingEllipse = Object.freeze({
    cx: Math.round(safeW * 0.5),
    cy: deskTopY + Math.max(2, Math.round(deskLipHeight * 0.75)),
    rx: Math.round(safeW * 0.27),
    ry: Math.max(3, Math.round(safeH * 0.024)),
  })

  return Object.freeze({
    width: safeW,
    height: safeH,
    deskTopY,
    deskHeight,
    deskLipHeight,
    figureBottomY,
    wallSplitY,
    archRect: Object.freeze({
      x: archX,
      y: archY,
      w: archW,
      h: archH,
      radius: archRadius,
    }),
    shelfRect: Object.freeze({
      x: shelfX,
      y: shelfY,
      w: shelfW,
      h: shelfH,
      radius: shelfRadius,
    }),
    shadowEllipse,
  })
}

/** Rest-state lock applied when F-N4 is ON so background and seated figure never drift or shake. */
export const CLAY_SETTING_REST_LOCK = Object.freeze({
  breathY: 0,
  headDriftX: 0,
  headDriftY: 0,
} as const)

export interface ClaySettingDocumentLike {
  readonly documentElement?: {
    readonly classList?: { contains(className: string): boolean }
    getAttribute?(name: string): string | null
  } | null
}

/** Resolves 'dark' when Studio's documentElement carries `.dark` or `data-theme="dark"`; defaults safely to 'light'. */
export function resolveClaySettingTheme(
  doc?: ClaySettingDocumentLike | null,
): ClaySettingTheme {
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
      if (typeof attr === 'string' && attr.trim().toLowerCase() === 'dark') {
        return 'dark'
      }
    } catch {
      // Ignore hostile getAttribute implementations and fall back to light.
    }
    return 'light'
  } catch {
    return 'light'
  }
}

function traceRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
): void {
  const r = Math.max(0, Math.min(radius, w / 2, h / 2))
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
}

function traceArch(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
): void {
  const r = Math.min(w / 2, h)
  const cx = x + w / 2
  const cy = y + r
  ctx.beginPath()
  ctx.moveTo(x, y + h)
  ctx.lineTo(x, cy)
  ctx.arc(cx, cy, r, Math.PI, 0, false)
  ctx.lineTo(x + w, y + h)
  ctx.closePath()
}

/**
 * Paints the static matte clay studio backdrop (wall gradient, soft arched key-light wash,
 * calm horizon wainscot band, matte clay shelf silhouette, and soft perimeter vignette).
 * Purely deterministic: takes no time argument and uses no randomness.
 */
export function paintClaySettingBackdrop(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  theme: ClaySettingTheme,
): void {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return
  }
  const palette = CLAY_SETTING_PALETTES[theme] ?? CLAY_SETTING_PALETTES.light
  const layout = computeClaySettingLayout(width, height)
  const { width: w, height: h, wallSplitY, archRect, shelfRect } = layout

  ctx.save()
  try {
    // 1. Matte clay studio wall gradient
    const wallGrad = ctx.createLinearGradient(0, 0, 0, h)
    wallGrad.addColorStop(0, palette.wallTop)
    wallGrad.addColorStop(1, palette.wallBottom)
    ctx.fillStyle = wallGrad
    ctx.fillRect(0, 0, w, h)

    // 2. Soft arched studio key-light alcove wash behind companion
    if (archRect.w > 0 && archRect.h > 0) {
      const archGrad = ctx.createLinearGradient(
        archRect.x,
        archRect.y,
        archRect.x,
        archRect.y + archRect.h,
      )
      archGrad.addColorStop(0, palette.archWash)
      archGrad.addColorStop(0.75, palette.archWash)
      archGrad.addColorStop(1, palette.archWashFade)
      traceArch(ctx, archRect.x, archRect.y, archRect.w, archRect.h)
      ctx.fillStyle = archGrad
      ctx.fill()
    }

    // 3. Quiet studio horizon / wainscot lower wall band
    if (wallSplitY < h) {
      ctx.fillStyle = palette.wallHorizon
      ctx.fillRect(0, wallSplitY, w, h - wallSplitY)
      ctx.fillStyle = palette.wallHorizonSeam
      ctx.fillRect(0, wallSplitY, w, 1)
    }

    // 4. Subtle matte clay wall shelf and quiet peripheral clay vessels
    if (shelfRect.w > 0 && shelfRect.h > 0) {
      // Soft matte clay vessels resting near outer ends of shelf (away from center avatar silhouette)
      const leftVesselW = Math.max(6, Math.round(w * 0.055))
      const leftVesselH = Math.max(10, Math.round(h * 0.1))
      const leftVesselX = shelfRect.x + Math.round(shelfRect.w * 0.04)
      const leftVesselY = shelfRect.y - leftVesselH + 1
      traceRoundedRect(
        ctx,
        leftVesselX,
        leftVesselY,
        leftVesselW,
        leftVesselH,
        Math.round(leftVesselW * 0.45),
      )
      ctx.fillStyle = palette.vesselLeft
      ctx.fill()

      const rightVesselW = Math.max(8, Math.round(w * 0.07))
      const rightVesselH = Math.max(8, Math.round(h * 0.068))
      const rightVesselX = shelfRect.x + shelfRect.w - rightVesselW - Math.round(shelfRect.w * 0.045)
      const rightVesselY = shelfRect.y - rightVesselH + 1
      traceRoundedRect(
        ctx,
        rightVesselX,
        rightVesselY,
        rightVesselW,
        rightVesselH,
        Math.round(rightVesselH * 0.42),
      )
      ctx.fillStyle = palette.vesselRight
      ctx.fill()

      // Soft shelf underside cast shadow
      ctx.fillStyle = palette.shelfShadow
      ctx.fillRect(
        shelfRect.x + 2,
        shelfRect.y + shelfRect.h,
        Math.max(0, shelfRect.w - 4),
        Math.max(2, Math.round(shelfRect.h * 0.45)),
      )

      // Matte clay shelf body
      traceRoundedRect(
        ctx,
        shelfRect.x,
        shelfRect.y,
        shelfRect.w,
        shelfRect.h,
        shelfRect.radius,
      )
      ctx.fillStyle = palette.shelfFill
      ctx.fill()

      // Subtle top edge matte highlight
      ctx.fillStyle = palette.shelfHighlight
      ctx.fillRect(
        shelfRect.x + shelfRect.radius,
        shelfRect.y,
        Math.max(0, shelfRect.w - shelfRect.radius * 2),
        1,
      )
    }

    // 5. Soft perimeter studio vignette keeping focus calmly centered
    const cx = w * 0.5
    const cy = h * 0.42
    const innerR = Math.min(w, h) * 0.34
    const outerR = Math.hypot(w * 0.65, h * 0.65)
    const vig = ctx.createRadialGradient(cx, cy, innerR, cx, cy, outerR)
    vig.addColorStop(0, 'rgba(0, 0, 0, 0)')
    vig.addColorStop(1, palette.vignetteEdge)
    ctx.fillStyle = vig
    ctx.fillRect(0, 0, w, h)
  } finally {
    ctx.restore()
  }
}

/**
 * Paints the static matte clay desk/table foreground over the lower edge of the seated companion
 * (y >= layout.deskTopY), including soft matte tabletop sheen, grounded contact shadow beneath
 * the seated figure, beveled lip highlight, and front desk edge.
 * Purely deterministic: takes no time argument and uses no randomness.
 */
export function paintClaySettingDesk(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  theme: ClaySettingTheme,
): void {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return
  }
  const palette = CLAY_SETTING_PALETTES[theme] ?? CLAY_SETTING_PALETTES.light
  const layout = computeClaySettingLayout(width, height)
  const { width: w, height: h, deskTopY, deskHeight, deskLipHeight, shadowEllipse } = layout
  if (deskHeight <= 0) return

  const surfaceHeight = Math.min(deskHeight, Math.max(deskLipHeight * 2, Math.round(deskHeight * 0.48)))
  const frontY = deskTopY + surfaceHeight
  const frontHeight = Math.max(0, h - frontY)

  ctx.save()
  try {
    // 1. Matte clay desk tabletop surface with gentle overhead sheen
    const topGrad = ctx.createLinearGradient(0, deskTopY, 0, deskTopY + surfaceHeight)
    topGrad.addColorStop(0, palette.deskSheen)
    topGrad.addColorStop(1, palette.deskTop)
    ctx.fillStyle = topGrad
    ctx.fillRect(0, deskTopY, w, surfaceHeight)

    // 2. Soft top back-edge bevel highlight along deskTopY
    ctx.fillStyle = palette.deskLipHighlight
    ctx.fillRect(0, deskTopY, w, Math.min(2, surfaceHeight))

    // 3. Soft grounded contact shadow ellipse directly beneath seated companion
    const maxRy = Math.floor(surfaceHeight / 2)
    if (shadowEllipse.rx > 0 && shadowEllipse.ry > 0 && maxRy >= 1) {
      const clampedRy = Math.min(shadowEllipse.ry, maxRy)
      const clampedCy = Math.max(
        deskTopY + clampedRy,
        Math.min(frontY - clampedRy, shadowEllipse.cy),
      )
      ctx.beginPath()
      ctx.ellipse(
        shadowEllipse.cx,
        clampedCy,
        shadowEllipse.rx,
        clampedRy,
        0,
        0,
        Math.PI * 2,
      )
      ctx.fillStyle = palette.contactShadow
      ctx.fill()
    }

    // 4. Beveled matte clay front edge / fascia
    if (frontHeight > 0) {
      const frontGrad = ctx.createLinearGradient(0, frontY, 0, h)
      frontGrad.addColorStop(0, palette.deskFrontEdge)
      frontGrad.addColorStop(1, palette.deskFrontDeep)
      ctx.fillStyle = frontGrad
      ctx.fillRect(0, frontY, w, frontHeight)

      // Soft bevel seam separating tabletop from front edge
      ctx.fillStyle = palette.deskSeam
      ctx.fillRect(0, frontY, w, 1)

      // Gentle beveled rim catch-light right above the front seam
      if (frontY - 1 >= deskTopY) {
        ctx.fillStyle = palette.deskLipHighlight
        ctx.fillRect(0, frontY - 1, w, 1)
      }
    }
  } finally {
    ctx.restore()
  }
}
