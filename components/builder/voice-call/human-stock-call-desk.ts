import type { DrawPlan } from '@/lib/studio-voice-call-ui'

type Size = { width: number; height: number }
export type HumanCallDesk = { deskTopY: number; panelCenterX: number }

export function humanStockDeskPlan(
  size: Size, contact: number, width: number, { deskTopY, panelCenterX }: HumanCallDesk, full: boolean,
): DrawPlan & { deskClipY: number } {
  // The reviewed tabletop starts at 406px and cuts the foreground at 421px.
  // Their 15px overlap keeps the resting forearms in contact with the desk.
  const contactStrip = contact * 15 / (421 - 12)
  const span = Math.max(1, Math.min(panelCenterX, width - panelCenterX) * 2)
  const tabletop = contact - contactStrip
  const k = Math.min(span / size.width, deskTopY / tabletop) * (full ? .9 : 1)
  const ox = panelCenterX - size.width * k / 2, oy = deskTopY - tabletop * k
  return {
    k, ox, oy, src: { sx: 0, sy: 0, sw: size.width, sh: size.height },
    dst: { x: ox, y: oy, w: size.width * k, h: size.height * k },
    deskClipY: deskTopY + contactStrip * k,
  }
}
