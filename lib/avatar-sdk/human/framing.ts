import type { DrawPlan, FramingRect } from '../geometry'

export type CompanionFraming = 'disc' | 'chest' | 'full'

/** One transform for the body and its patches. A disc covers, a video frame contains. */
export function framingPlan(framing: CompanionFraming, rect: FramingRect, frame: { width: number; height: number },
  canvasW: number, canvasH: number): DrawPlan {
  const fit = framing === 'disc' ? Math.max : Math.min
  const k = fit(canvasW / rect.sw, canvasH / rect.sh)
  const ox = (canvasW - rect.sw * k) / 2 - rect.sx * k, oy = (canvasH - rect.sh * k) / 2 - rect.sy * k
  const x0 = Math.max(rect.sx, 0), y0 = Math.max(rect.sy, 0)
  const x1 = Math.min(rect.sx + rect.sw, frame.width), y1 = Math.min(rect.sy + rect.sh, frame.height)
  const src = { sx: x0, sy: y0, sw: Math.max(0, x1 - x0), sh: Math.max(0, y1 - y0) }
  return { k, ox, oy, src, dst: { x: ox + x0 * k, y: oy + y0 * k, w: src.sw * k, h: src.sh * k } }
}
