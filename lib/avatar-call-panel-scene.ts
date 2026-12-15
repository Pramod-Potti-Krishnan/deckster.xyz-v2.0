// COMP-1 Call Panel Scene & Zero-Flicker Composition (CHIEF-UX 21:36Z build spec + PK 21:33Z/21:34Z/21:37Z).
// Pure, import-free, zero-console, zero-React, zero-time, zero-random module:
//  - Full-bleed edge-to-edge soft low-contrast theme-aware room backdrop (no props, no inner box).
//  - Foreground seated desk surface (top at 74% of panel height, strictly within 70-78%, no props).
//  - Universal fixed seated-bust composition across all poses for every companion (stock & private):
//    head top 8-12%, eyes ~1/3, chest-up bust 55-65% above desk, zero neck cuts, hands/gestures visible,
//    head drift <= 8 px on pose swaps, and lower bust cleanly overlapped by the foreground desk.
//  - Deterministic pack frame preload order & zero-blank-frame drawable selector.

export type CallPanelTheme = 'light' | 'dark'

export interface CallPanelBox {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

export interface CallPanelManifestLike {
  readonly size: { readonly width: number; readonly height: number }
  readonly bbox: CallPanelBox
  readonly neutral: string
  readonly frames: Readonly<Record<string, { readonly src: string; readonly bbox?: CallPanelBox }>>
  readonly clips?: Readonly<Record<string, { readonly frames: readonly string[] }>>
  readonly face?: unknown
}

export interface SeatedBustOptions {
  /** True when the pack carries a parsed layered (v2) face (human bust layout). */
  readonly hasLayeredFace?: boolean
  /** Horizontal center offset ratio (-0.2..0.2) when a side transcript/drawer opens. */
  readonly centerOffsetRatio?: number
  /** Video framing mode: 'chest' (default seated bust) or 'full' (wider full-body view still tucked behind desk). */
  readonly framing?: 'chest' | 'full'
}

export interface SeatedBustPlan {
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
  readonly figureBottomY: number
  readonly panelCenterX: number
  readonly isBustPack: boolean
  readonly visibleBboxFraction: number
}

export interface CallPanelPalette {
  readonly wallTop: string
  readonly wallBottom: string
  readonly keyWashCenter: string
  readonly keyWashMid: string
  readonly keyWashEdge: string
  readonly vignetteEdge: string
  readonly deskTop: string
  readonly deskMid: string
  readonly deskBottom: string
  readonly deskLipHighlight: string
  readonly deskSeam: string
  readonly contactShadowCenter: string
  readonly contactShadowEdge: string
}

export const CALL_PANEL_DESK_TOP_RATIO = 0.74
export const CALL_PANEL_HEAD_TOP_RATIO = 0.1
export const CALL_PANEL_BUST_VISIBLE_FRACTION = 0.94
export const CALL_PANEL_FULLBODY_VISIBLE_FRACTION = 0.74
export const CALL_PANEL_MAX_CENTER_OFFSET = 0.2

export const CALL_PANEL_PALETTES: Readonly<Record<CallPanelTheme, CallPanelPalette>> = Object.freeze({
  light: Object.freeze({
    wallTop: '#F2EFEA',
    wallBottom: '#E2DDD5',
    keyWashCenter: 'rgba(251, 249, 246, 0.44)',
    keyWashMid: 'rgba(249, 247, 243, 0.18)',
    keyWashEdge: 'rgba(249, 247, 243, 0)',
    vignetteEdge: 'rgba(154, 142, 128, 0.08)',
    deskTop: '#DACBB8',
    deskMid: '#CEBDA8',
    deskBottom: '#BFAEA0',
    deskLipHighlight: 'rgba(246, 239, 228, 0.62)',
    deskSeam: 'rgba(136, 118, 98, 0.28)',
    contactShadowCenter: 'rgba(72, 57, 42, 0.16)',
    contactShadowEdge: 'rgba(72, 57, 42, 0)',
  }),
  dark: Object.freeze({
    wallTop: '#242933',
    wallBottom: '#161A22',
    keyWashCenter: 'rgba(64, 72, 88, 0.34)',
    keyWashMid: 'rgba(54, 61, 76, 0.14)',
    keyWashEdge: 'rgba(54, 61, 76, 0)',
    vignetteEdge: 'rgba(6, 8, 12, 0.22)',
    deskTop: '#3A3532',
    deskMid: '#2F2B29',
    deskBottom: '#23201F',
    deskLipHighlight: 'rgba(148, 139, 132, 0.24)',
    deskSeam: 'rgba(8, 8, 10, 0.48)',
    contactShadowCenter: 'rgba(6, 6, 8, 0.34)',
    contactShadowEdge: 'rgba(6, 6, 8, 0)',
  }),
})

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min
  return Math.min(max, Math.max(min, value))
}

function validBox(box: CallPanelBox | undefined | null): box is CallPanelBox {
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

function manifestHasLayeredHeads(manifest: CallPanelManifestLike): boolean {
  const face = manifest.face
  if (!face || typeof face !== 'object' || Array.isArray(face)) return false
  const heads = (face as { heads?: unknown }).heads
  return Boolean(heads && typeof heads === 'object' && !Array.isArray(heads) && Object.keys(heads as object).length > 0)
}

/**
 * Classifies whether a pack is a chest/waist-up bust pack (Maya & human owner packs)
 * vs a full-body standing character pack (Felix & Bob, whose feet occupy the lower ~24%).
 * Uses manifest geometry & clip structure only — zero per-companion name hardcoding.
 */
export function isSeatedBustManifest(
  manifest: CallPanelManifestLike,
  hasLayeredFace?: boolean,
): boolean {
  if (hasLayeredFace === true || manifestHasLayeredHeads(manifest)) return true
  const clips = manifest.clips
  const hasFootClip = Boolean(clips && Object.prototype.hasOwnProperty.call(clips, 'lift_foot'))
  if (hasFootClip) return false
  const neutralFrame = manifest.frames?.[manifest.neutral]
  const neutralBox = validBox(neutralFrame?.bbox) ? neutralFrame!.bbox! : manifest.bbox
  if (!validBox(neutralBox)) return true
  return neutralBox.width / neutralBox.height >= 0.78
}

/**
 * Computes ONE fixed, deterministic seated-bust transform for all poses of a companion pack.
 * - Uses only manifest.size, manifest.bbox, and neutral.bbox (never recomputes per pose -> 0 px framing jitter).
 * - Places head top at ~10% (8-12%), eyes at ~1/3, chest-up bust 55-65% above desk,
 *   and foreground desk top at 74% (70-78%), always overlapping the lower bust (figureBottomY > deskTopY).
 */
export function computeSeatedBustPlan(
  manifest: CallPanelManifestLike,
  canvasWidth: number,
  canvasHeight: number,
  options: SeatedBustOptions = {},
): SeatedBustPlan {
  const safeW = Number.isFinite(canvasWidth) && canvasWidth > 0 ? Math.round(canvasWidth) : 0
  const safeH = Number.isFinite(canvasHeight) && canvasHeight > 0 ? Math.round(canvasHeight) : 0
  const deskTopY = Math.round(safeH * CALL_PANEL_DESK_TOP_RATIO)
  const deskHeight = Math.max(0, safeH - deskTopY)
  const headTopTargetY = Math.round(safeH * CALL_PANEL_HEAD_TOP_RATIO)

  const frameW = Number.isFinite(manifest?.size?.width) && manifest.size.width > 0 ? manifest.size.width : 1
  const frameH = Number.isFinite(manifest?.size?.height) && manifest.size.height > 0 ? manifest.size.height : 1
  const bbox: CallPanelBox = validBox(manifest?.bbox)
    ? manifest.bbox
    : { x: 0, y: 0, width: frameW, height: frameH }
  const neutralFrame = manifest?.frames?.[manifest.neutral]
  const neutralBox: CallPanelBox = validBox(neutralFrame?.bbox) ? neutralFrame!.bbox! : bbox

  const isBustPack = isSeatedBustManifest(manifest, options.hasLayeredFace)
  const visibleBboxFraction =
    options.framing === 'full'
      ? CALL_PANEL_BUST_VISIBLE_FRACTION
      : isBustPack
        ? CALL_PANEL_BUST_VISIBLE_FRACTION
        : CALL_PANEL_FULLBODY_VISIBLE_FRACTION

  const visibleSrcH = Math.max(1, bbox.height * visibleBboxFraction)
  const targetVisibleH = Math.max(1, deskTopY - headTopTargetY)

  const kByHeight = safeH > 0 ? targetVisibleH / visibleSrcH : 0
  const kByNeutralWidth = safeW > 0 ? (safeW * 0.98) / Math.max(1, neutralBox.width) : 0
  const kByUnionWidth = safeW > 0 ? (safeW * 1.24) / Math.max(1, bbox.width) : 0
  const k = Math.max(0, Math.min(kByHeight, kByNeutralWidth, kByUnionWidth))

  // Always anchor the lower bust cleanly behind deskTopY when width-constrained so the figure never floats above the desk.
  const oy =
    k < kByHeight
      ? deskTopY - (bbox.y + visibleSrcH) * k
      : headTopTargetY - bbox.y * k

  const offsetRatio = clamp(options.centerOffsetRatio ?? 0, -CALL_PANEL_MAX_CENTER_OFFSET, CALL_PANEL_MAX_CENTER_OFFSET)
  const panelCenterX = Math.round(safeW * (0.5 + offsetRatio))
  const bboxCenterX = bbox.x + bbox.width * 0.5
  const ox = panelCenterX - bboxCenterX * k

  const src = Object.freeze({ sx: 0, sy: 0, sw: frameW, sh: frameH })
  const dst = Object.freeze({ x: ox, y: oy, w: frameW * k, h: frameH * k })
  const headTopY = oy + bbox.y * k
  const figureBottomY = oy + (bbox.y + bbox.height) * k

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
    figureBottomY,
    panelCenterX,
    isBustPack,
    visibleBboxFraction,
  })
}

/**
 * Paints the full-bleed, soft, low-contrast theme-aware room backdrop (no inner box, no props).
 * Purely deterministic: 4 args only (no time, no randomness -> 0 rest-frame pixel diff).
 */
export function paintCallPanelBackdrop(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  theme: CallPanelTheme,
): void {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return
  const w = Math.round(width)
  const h = Math.round(height)
  const palette = CALL_PANEL_PALETTES[theme] ?? CALL_PANEL_PALETTES.light

  ctx.save()
  try {
    // 1. Calm vertical room wall gradient
    const wallGrad = ctx.createLinearGradient(0, 0, 0, h)
    wallGrad.addColorStop(0, palette.wallTop)
    wallGrad.addColorStop(1, palette.wallBottom)
    ctx.fillStyle = wallGrad
    ctx.fillRect(0, 0, w, h)

    // 2. Soft centered radial key-light wash behind the face so the companion leads cleanly
    const washRadius = Math.max(w, h) * 0.62
    const washGrad = ctx.createRadialGradient(w * 0.5, h * 0.34, 0, w * 0.5, h * 0.34, washRadius)
    washGrad.addColorStop(0, palette.keyWashCenter)
    washGrad.addColorStop(0.55, palette.keyWashMid)
    washGrad.addColorStop(1, palette.keyWashEdge)
    ctx.fillStyle = washGrad
    ctx.fillRect(0, 0, w, h)

    // 3. Subtle perimeter vignette keeping edges calm without creating an inner box
    const outerR = Math.hypot(w * 0.55, h * 0.55)
    const vigGrad = ctx.createRadialGradient(w * 0.5, h * 0.44, outerR * 0.5, w * 0.5, h * 0.44, outerR)
    vigGrad.addColorStop(0, 'rgba(0, 0, 0, 0)')
    vigGrad.addColorStop(1, palette.vignetteEdge)
    ctx.fillStyle = vigGrad
    ctx.fillRect(0, 0, w, h)
  } finally {
    ctx.restore()
  }
}

/**
 * Paints the foreground theme-aware desk surface overlapping the lower bust (top at 74% of panel height, no props).
 * Purely deterministic: never bleeds above deskTopY and 100% opaque across y >= deskTopY.
 */
export function paintCallPanelDesk(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  theme: CallPanelTheme,
  centerX?: number,
): void {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return
  const w = Math.round(width)
  const h = Math.round(height)
  const deskTopY = Math.round(h * CALL_PANEL_DESK_TOP_RATIO)
  const deskHeight = h - deskTopY
  if (deskHeight <= 0) return

  const palette = CALL_PANEL_PALETTES[theme] ?? CALL_PANEL_PALETTES.light
  const cx = typeof centerX === 'number' && Number.isFinite(centerX) ? clamp(centerX, 0, w) : w * 0.5

  ctx.save()
  try {
    // 1. Opaque matte foreground tabletop surface
    const deskGrad = ctx.createLinearGradient(0, deskTopY, 0, h)
    deskGrad.addColorStop(0, palette.deskTop)
    deskGrad.addColorStop(0.18, palette.deskMid)
    deskGrad.addColorStop(1, palette.deskBottom)
    ctx.fillStyle = deskGrad
    ctx.fillRect(0, deskTopY, w, deskHeight)

    // 2. Subtle bevel highlight along the upper desk lip
    const lipH = Math.max(2, Math.round(h * 0.005))
    ctx.fillStyle = palette.deskLipHighlight
    ctx.fillRect(0, deskTopY + 1, w, lipH)

    // 3. Soft radial contact shadow directly beneath the seated bust on the desk surface
    ctx.save()
    ctx.beginPath()
    ctx.rect(0, deskTopY, w, deskHeight)
    ctx.clip()
    const rx = Math.max(12, w * 0.34)
    const ry = Math.max(6, h * 0.032)
    const sy = deskTopY + Math.max(2, ry * 0.55)
    ctx.translate(cx, sy)
    ctx.scale(1, ry / rx)
    const shGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, rx)
    shGrad.addColorStop(0, palette.contactShadowCenter)
    shGrad.addColorStop(1, palette.contactShadowEdge)
    ctx.fillStyle = shGrad
    ctx.beginPath()
    ctx.arc(0, 0, rx, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()

    // 4. Crisp 1 px horizon seam separating bust/wall from foreground desk edge
    ctx.fillStyle = palette.deskSeam
    ctx.fillRect(0, deskTopY, w, 1)
  } finally {
    ctx.restore()
  }
}

/**
 * Returns every unique frame id in a pack in deterministic priority order for upfront preload:
 * neutral -> idle_breathe -> talk_neutral -> remaining clips -> remaining manifest frames.
 */
export function collectPackFrameIds(manifest: CallPanelManifestLike): string[] {
  const ordered: string[] = []
  const seen = new Set<string>()
  const add = (id: string | undefined) => {
    if (!id || seen.has(id) || !manifest.frames || !Object.prototype.hasOwnProperty.call(manifest.frames, id)) return
    seen.add(id)
    ordered.push(id)
  }
  add(manifest.neutral)
  const clips = manifest.clips ?? {}
  for (const priorityClip of ['idle_breathe', 'talk_neutral', 'blink', 'nod', 'head_tilt', 'wave', 'present']) {
    const clip = clips[priorityClip]
    if (clip && Array.isArray(clip.frames)) {
      for (const id of clip.frames) add(id)
    }
  }
  for (const clip of Object.values(clips)) {
    if (clip && Array.isArray(clip.frames)) {
      for (const id of clip.frames) add(id)
    }
  }
  for (const id of Object.keys(manifest.frames ?? {})) add(id)
  return ordered
}

/**
 * Zero-blank-frame selector: NEVER switches to an unloaded/undecoded frame.
 * Holds the previously painted frame until the newly requested frame is decoded & ready.
 */
export function selectDrawableFrameId(
  requestedId: string,
  lastPaintedId: string | null,
  neutralId: string,
  isReady: (id: string) => boolean,
): string | null {
  if (requestedId && isReady(requestedId)) return requestedId
  if (lastPaintedId && isReady(lastPaintedId)) return lastPaintedId
  if (neutralId && isReady(neutralId)) return neutralId
  return null
}

/**
 * Measures maximum vertical head-top drift (in canvas px) across a set of pose frames
 * when rendered through one fixed SeatedBustPlan.
 */
export function measureHeadDriftPx(
  manifest: CallPanelManifestLike,
  plan: SeatedBustPlan,
  frameIds: readonly string[],
): number {
  const neutralBox = manifest.frames?.[manifest.neutral]?.bbox ?? manifest.bbox
  if (!validBox(neutralBox) || !Number.isFinite(plan.k) || plan.k <= 0) return 0
  const baseHeadY = plan.oy + neutralBox.y * plan.k
  let maxDrift = 0
  for (const id of frameIds) {
    const box = manifest.frames?.[id]?.bbox
    if (!validBox(box)) continue
    const drift = Math.abs(plan.oy + box.y * plan.k - baseHeadY)
    if (drift > maxDrift) maxDrift = drift
  }
  return maxDrift
}
