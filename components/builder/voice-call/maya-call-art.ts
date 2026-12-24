import { createHumanBehaviorPlaybackSampler, type HumanBehaviorPlaybackSample, type HumanTierCapabilities } from '@/lib/avatar-human-behavior'
import type { CompanionFace } from '@/lib/studio/voice/companion-face'
import type { DrawPlan } from '@/lib/studio-voice-call-ui'
import { warpMayaFace } from './maya-call-face-warp'

type Size = { width: number; height: number }
type Tier = 'face' | 'motion'
type Camera = { deskTopY: number; panelCenterX: number }
const heads = ['greeting', 'interest', 'yes'] as const
const hands = ['present', 'welcome'] as const

/** Align the reviewed 406px surface to the chosen desk. Keep the 15px contact strip above the foreground crop. */
export function mayaDeskPlan(size: Size, width: number, camera: Camera, full: boolean): DrawPlan {
  const { deskTopY, panelCenterX } = camera
  const contact = size.height * (406 - 12) / 426
  const room = Math.max(1, Math.min(panelCenterX, width - panelCenterX) * 2)
  const k = Math.min(room / size.width, deskTopY * 426 / (406 * size.height)) * (full ? .9 : 1)
  const ox = panelCenterX - size.width * k / 2, oy = deskTopY - contact * k
  return {
    k, ox, oy, src: { sx: 0, sy: 0, sw: size.width, sh: size.height },
    dst: { x: ox, y: oy, w: size.width * k, h: size.height * k },
  }
}

export type MayaCallArt = NonNullable<Awaited<ReturnType<typeof loadMayaCallArt>>>

export async function loadMayaCallArt(tier: Tier, size: Size, face: CompanionFace, signal: AbortSignal) {
  const eyes = face.pieces.eyes.front, mouth = face.pieces.mouth.front
  if (signal.aborted) return null
  const images = new Map<string, ImageBitmap>()
  let disposed = false
  const dispose = () => {
    disposed = true
    for (const image of images.values()) image.close()
    images.clear()
  }
  async function load(key: string, width = size.width, height = size.height) {
    if (disposed || signal.aborted) return
    const response = await fetch('/api/avatar/pilot/maya-call/' + tier + '/' + key + '.webp',
      { credentials: 'same-origin', redirect: 'error', signal })
    if (!response.ok || signal.aborted) throw new Error('Maya call asset unavailable')
    const image = await createImageBitmap(await response.blob())
    if (disposed || signal.aborted || image.width !== width || image.height !== height) {
      image.close()
      throw new Error('Unexpected Maya call asset')
    }
    images.set(key, image)
  }
  try {
    await load('rest')
    if (signal.aborted) { dispose(); return null }
  } catch {
    dispose()
    return null
  }
  const rest = images.get('rest')!
  const overrides = new Map<string, ImageBitmap>()
  async function patches() {
    if (!eyes || !mouth) return false
    const results = await Promise.allSettled([
      load('eyes-front-half', 312, 114), load('eyes-front-closed', 312, 114), load('mouth-front-fv', 220, 128),
    ])
    if (disposed || signal.aborted) return false
    for (const [src, key] of [[eyes.half, 'eyes-front-half'], [eyes.closed, 'eyes-front-closed'], [mouth.fv, 'mouth-front-fv']]) {
      const image = images.get(key)
      if (image) overrides.set(src, image)
    }
    return results.every(result => result.status === 'fulfilled')
  }
  const available = new Set<string>()
  // Only a complete sequence can be sampled. The first rest and speech never wait for optional motion.
  async function sequences() {
    const kinds = [...(tier === 'motion' ? hands : []), ...heads]
    for (const kind of kinds) {
      const count = kind === 'present' || kind === 'welcome' ? 4 : 10
      for (let start = 1; start <= count; start += 4) {
        if (disposed || signal.aborted) return false
        const batch = Array.from({ length: Math.min(4, count - start + 1) }, (_, i) => load(kind + '-' + (start + i)))
        if ((await Promise.allSettled(batch)).some(item => item.status === 'rejected')) break
        if (start + 4 > count) available.add(kind)
      }
    }
    return available.size === kinds.length
  }
  const ready = Promise.all([patches(), sequences()]).then(results => results.every(Boolean))
  const sample = createHumanBehaviorPlaybackSampler()
  let epoch = -1
  let capabilities: HumanTierCapabilities = { head: [], brows: [] }
  function frame(playback: HumanBehaviorPlaybackSample | null, speaking: boolean, audible: boolean, reducedMotion: boolean) {
    // Never enter a gesture midway if the final cel arrived during its turn.
    if (playback && playback.identity.epoch > epoch) {
      epoch = playback.identity.epoch
      capabilities = {
        head: heads.filter(kind => available.has(kind)), brows: ['lift'],
        deskRest: tier === 'motion', hands: hands.filter(kind => available.has(kind)),
      }
    }
    const pose = sample(playback, capabilities, { audible: speaking || audible, reducedMotion })
    const head = pose.head
    const gesture = speaking || pose.returning || playback?.streaming ? pose.hands : null
    const phase = head ? Math.round(10 * Math.sin(Math.PI * head.progress) ** 2)
      : gesture ? Math.round(4 * gesture.progress) : 0
    const kind = phase ? (head ?? gesture)!.kind : 'rest'
    return {
      kind, bitmap: images.get(phase ? kind + '-' + phase : 'rest')!,
      baked: Boolean(head && phase), brow: speaking ? pose.brows?.progress ?? 0 : 0,
    }
  }
  return { rest, frame, overrides, ready, dispose, warpMayaFace, mayaDeskPlan }
}
