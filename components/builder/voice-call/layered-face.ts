// Host-only switches and the legacy same-origin loader stay outside the SDK.
import {
  createLayeredPainter as createPainter,
  type LayeredPack,
  type LayeredPainterDeps as RendererDeps,
} from '../../../lib/avatar-sdk/human/layered-face'
import { AVATAR_LIP_SYNC_ENABLED } from '@/lib/avatar-lip-sync'
import { AVATAR_SMOOTH_GESTURES_ENABLED } from '@/lib/avatar-gesture-motion'
import { AVATAR_CLAY_SETTING_ENABLED } from '@/lib/avatar-clay-setting'
import { AVATAR_THINKING_GAZE_ENABLED } from '@/lib/avatar-thinking-gaze'

export { parsedLayeredFace } from '../../../lib/avatar-sdk/human/layered-face'
export type { LayeredPack, LayeredPaintInput } from '../../../lib/avatar-sdk/human/layered-face'
export type LayeredPainterDeps = Pick<RendererDeps, 'pilotShapes' | 'pilotMouth' | 'createCanvas' | 'now'>
  & Partial<Pick<RendererDeps, 'loadImage'>>

async function loadImage(url: string) {
  const response = await fetch(url, { credentials: 'same-origin' })
  if (!response.ok) throw new Error('Face piece unavailable.')
  return createImageBitmap(await response.blob())
}

export function createLayeredPainter(
  pack: LayeredPack, face: Parameters<typeof createPainter>[1], deps: LayeredPainterDeps = {},
) {
  return createPainter(pack, face, {
    get pilotShapes() { return deps.pilotShapes },
    pilotMouth: deps.pilotMouth,
    createCanvas: deps.createCanvas,
    now: deps.now,
    loadImage: deps.loadImage ?? loadImage,
    lipSync: AVATAR_LIP_SYNC_ENABLED,
    steadyHead: AVATAR_SMOOTH_GESTURES_ENABLED || AVATAR_CLAY_SETTING_ENABLED,
    thinkingGaze: AVATAR_THINKING_GAZE_ENABLED,
  })
}
