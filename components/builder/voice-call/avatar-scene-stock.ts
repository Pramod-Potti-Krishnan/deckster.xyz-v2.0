import { fetchAvatarAsset, loadCastSource } from '@/lib/avatar-cast'
import { checkedScene, paintSupport, sceneCamera, type CheckedScene, type SceneRig, type ScenePack } from '@/lib/avatar-scene'
import { createHumanBehaviorPlaybackSampler } from '@/lib/avatar-human-behavior'
import { loadCompanionPack, scopedPackRoot, type CompanionPackContext, type CompanionFraming } from '@/lib/studio-voice-call-ui'
import { parseBirdMotionManifest, resolveCompanionClip, type BirdMotionManifest } from '@/lib/studio/voice/bird-motion'
import {
  FALLBACK_SLIGHT_REST, readSpeechMouth, v1SpeechShapeIndex, createMouthMaskPainter,
} from './avatar-mouth-mask'
import type { CompanionPlayerProps, LoadedPack } from './companion-player'

// The comparison board uses the ordinary level-driven framing and clip path on
// exactly the same retained bytes. It never resolves an unpinned legacy URL.
export async function loadComparisonPack(id: string, framing: CompanionFraming,
  context: CompanionPackContext, signal: AbortSignal): Promise<LoadedPack | null> {
  if (!context.revision || context.entry?.id !== id) return null
  const source = await loadCastSource(context.revision)
  const entry = source.entries.find(row => row.id === id)
  if (!entry || source.service !== context.service) return null
  const catalog = await loadCompanionPack(id, framing, async url => {
    const response = await fetchAvatarAsset(url, signal)
    if (!response.ok) throw new Error('Presenter unavailable.')
    return response.json()
  }, parseBirdMotionManifest, { entry, signal, service: source.service, revision: source.revision })
  if (!catalog || signal.aborted) return null
  return { ...catalog, resolve: name => resolveCompanionClip(catalog.manifest, name) }
}

export async function loadScenePack(selection: ScenePack, signal: AbortSignal): Promise<LoadedPack> {
  const revision = selection.root.split('/').at(-3)
  if (!revision || !/^[a-f0-9]{64}$/.test(revision)) throw new Error('Missing scene revision.')
  const source = await loadCastSource(revision)
  const entry = source.entries.find(row => row.id === selection.id)
  const scope = { entry, revision, service: source.service, signal }
  if (signal.aborted || !entry || entry.rig !== 'frames' || scopedPackRoot(selection.id, scope) + '/' !== selection.root) {
    throw new Error('Invalid scene selection.')
  }
  const result = await loadCompanionPack(entry.id, selection.tier === 'face' ? 'disc' : 'full', async url => {
    const response = await fetchAvatarAsset(url, signal)
    if (!response.ok) throw new Error('Scene unavailable.')
    return response.json()
  }, parseBirdMotionManifest, scope)
  if (!result || signal.aborted) throw new Error('Scene unavailable.')
  const scene = checkedScene(entry.id, revision, selection.tier, result.manifest, result.mask)
  return { ...result, scene, resolve: name => resolveCompanionClip(result.manifest, name) }
}

type LiveScene = Pick<CompanionPlayerProps, 'getTimingSignal' | 'getHumanCallBehavior' | 'getLevel' |
  'reducedMotion' | 'centerOffsetRatio' | 'sheetOpen' | 'onMotionFrame'>

const capabilities = { head: [], brows: [], deskRest: true, hands: ['present', 'welcome'] } as const

/**
 * Keep the original blend across the neck and pelvis. At the sides the moving
 * artwork must reach above raised thumbs and below the last folded feather.
 * Otherwise a horizontal cut truncates the gesture AND keeps the resting tip.
 * Coordinates and feathering are native pixels, independent of output DPR.
 */
function gestureMatte(width: number, height: number, rig: CheckedScene['rig']) {
  const matte = document.createElement('canvas')
  matte.width = width
  matte.height = height
  const ctx = matte.getContext('2d')
  if (!ctx) throw new Error('Canvas unavailable.')
  const pixels = ctx.createImageData(width, height)
  const { shoulders, hips, raisedTips, foldedTips } = rig
  const reach = (x: number, edge: SceneRig['raisedTips']) =>
    edge ? Math.min(1, Math.max(0, edge[0] - x, x - edge[1]) / 36) : 0
  for (let x = 0; x < width; x++) {
    const above = reach(x + .5, raisedTips)
    const below = reach(x + .5, foldedTips)
    const top = shoulders + above * ((raisedTips?.[2] ?? shoulders) - shoulders)
    const bottom = hips + below * ((foldedTips?.[2] ?? hips) - hips)
    // Keep the broad blend over clothing. Shorter outer fades fall in empty
    // space so neither the old silhouette nor a translucent fingertip remains.
    const rise = 24 - above * 8
    const fall = 38 - below * 22
    for (let y = Math.floor(top); y < Math.ceil(bottom); y++) {
      const alpha = Math.max(0, Math.min(1, (y + .5 - top) / rise, (bottom - y - .5) / fall))
      pixels.data[(y * width + x) * 4 + 3] = Math.round(255 * alpha)
    }
  }
  ctx.putImageData(pixels, 0, 0)
  return matte
}

/** Shared by the call canvas and the isolated, transparent silhouette proof. */
export function registeredBody(size: BirdMotionManifest['size'], scene: CheckedScene,
  bitmap: (key: string) => ImageBitmap) {
  const { width, height } = size
  let result: HTMLCanvasElement | undefined
  let body: HTMLCanvasElement | undefined
  let matte: HTMLCanvasElement | undefined
  let previous: string | undefined
  return (key: string) => {
    const resting = bitmap(scene.rest)
    if (scene.tier === 'face') return resting
    if (previous === key && result) return result
    result ??= document.createElement('canvas')
    body ??= document.createElement('canvas')
    if (result.width !== width) result.width = body.width = width
    if (result.height !== height) result.height = body.height = height
    const context = result.getContext('2d')
    const art = body.getContext('2d')
    if (!context || !art) throw new Error('Canvas unavailable.')
    context.globalCompositeOperation = 'source-over'
    context.clearRect(0, 0, width, height)
    context.drawImage(resting, 0, 0, width, height)
    previous = key
    if (key === scene.rest) return result
    art.globalCompositeOperation = 'source-over'
    art.clearRect(0, 0, width, height)
    // Compute once per loaded pack and only after its first real gesture.
    matte ??= gestureMatte(width, height, scene.rig)
    art.drawImage(bitmap(key), 0, 0, width, height)
    art.globalCompositeOperation = 'destination-in'
    art.drawImage(matte, 0, 0)
    context.globalCompositeOperation = 'destination-out'
    context.drawImage(matte, 0, 0)
    context.globalCompositeOperation = 'lighter'
    context.drawImage(body, 0, 0)
    return result
  }
}

export function createStockScene(
  scene: CheckedScene, manifest: BirdMotionManifest, bitmap: (id: string) => ImageBitmap,
) {
  const sample = createHumanBehaviorPlaybackSampler()
  const drawMouth = createMouthMaskPainter()
  const body = registeredBody(manifest.size, scene, bitmap)
  let memory = FALLBACK_SLIGHT_REST
  const reference = (index: number) => {
    const key = scene.talk[index]!
    return { bitmap: bitmap(key), aperture: scene.mask[key]! }
  }
  const target = scene.mask[scene.rest]!
  return (context: CanvasRenderingContext2D, live: LiveScene, now: number, dark: boolean) => {
    const { canvas } = context
    const signal = live.getTimingSignal?.() ?? null
    const speaking = Boolean(signal?.active)
    const { sample: shape, memory: next } = readSpeechMouth(signal, live.getLevel(), now, speaking, live.reducedMotion, memory, true)
    memory = next
    const playback = live.getHumanCallBehavior?.() ?? null
    const { hands, returning } = sample(playback, capabilities, {
      audible: speaking, reducedMotion: live.reducedMotion || scene.tier === 'face',
    })
    const sequence = hands && (speaking || returning || playback?.streaming) ? scene[hands.kind] : []
    const pose = hands && sequence.length && hands.progress > 0
      ? sequence[Math.min(sequence.length-1, Math.floor(hands.progress * sequence.length))]!
      : scene.rest
    const camera = sceneCamera(scene.rig, scene.tier, canvas.width, canvas.height, manifest.size,
      live.centerOffsetRatio, live.sheetOpen)
    // The menu/question panel has a maximum height only. End the whole video
    // (including the room) at the same edge as the portrait while it is open.
    // The sheet can be short or transparent and must never serve as a mask.
    if (canvas.style) {
      const inset = scene.tier === 'face' ? canvas.height - camera.stageHeight : 0
      const crop = inset > 0 ? `inset(0 0 ${100 * inset / canvas.height}% 0)` : ''
      if (canvas.style.clipPath !== crop) canvas.style.clipPath = crop
    }
    if (scene.tier === 'motion') paintSupport(context, camera, scene.rig, dark)
    const { dst } = camera.plan
    context.drawImage(body(pose), dst.x, dst.y, dst.w, dst.h)
    const ok = shape.mouth === 'closed' && shape.mouthMix === 1 || drawMouth(context, manifest.size, camera.plan, 0, {
      target,
      prior: reference(v1SpeechShapeIndex(shape.previousMouth, 9)),
      current: reference(v1SpeechShapeIndex(shape.mouth, 9)),
      blend: shape.mouthMix,
    })
    const mouth = ok ? shape.mouth : 'closed'
    canvas.dataset.sceneMouth = canvas.dataset.faceMouth = mouth
    canvas.dataset.sceneTiming = speaking && !live.reducedMotion ? signal?.speechMode ?? 'rest' : 'rest'
    canvas.dataset.scenePose = pose
    canvas.dataset.sceneId = manifest.bird
    canvas.dataset.sceneTier = scene.tier
    canvas.dataset.sceneSupport = scene.tier === 'face' ? 'none' : scene.rig.support
    canvas.dataset.sceneReady = 'true'
    live.onMotionFrame?.({ tMs: now, mouth, pose, secondPose: null, fadeAlpha: 1,
      audioTimeMs: signal?.active ? signal.getAudioTimeMs() : null })
  }
}
