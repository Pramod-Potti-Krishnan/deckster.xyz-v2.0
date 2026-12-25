import { paintClock } from '../avatar-paint-clock'
import { readSpeechMouth, FALLBACK_SLIGHT_REST } from '../avatar-mouth-mask'
import { faceCamera } from '../avatar-scene'
import type { HumanBehaviorPlaybackSample } from '../avatar-human-behavior'
import type { UtteranceTimingSignal } from '../timing'
import { parseCompanionFace } from './companion-face'
import type { HumanImageLoader } from './images'
import { createLayeredPainter } from './layered-face'
import type { BirdMotionManifest } from './manifest'
import { loadHumanStockCallArt, parseStockBehavior } from './stock-art'
import { loadMayaCallArt } from './maya-art'

export interface HumanRendererOptions {
  id: string
  tier: 'motion' | 'face'
  /** Host-authorized manifest.json and behavior/manifest.json, parsed as JSON. */
  manifest: unknown
  behavior?: unknown
  loadImage: HumanImageLoader
  /** Maya's separately authored rest, hand cels and corrections use a distinct asset root. */
  loadMayaImage?: HumanImageLoader
  signal?: AbortSignal
  createCanvas?: () => HTMLCanvasElement
  now?: () => number
}

export interface HumanDrawInput {
  signal?: UtteranceTimingSignal | null
  playback?: HumanBehaviorPlaybackSample | null
  reducedMotion?: boolean
  /** In canvas backing pixels. Match the host's desk edge. Defaults to 74% of height. */
  deskTopY?: number
  panelCenterX?: number
  full?: boolean
}

const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const dimension = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v > 0 && v <= 4096

/** Only the neutral front anchor is used. Ignore arbitrary body clips in an incoming pack. */
function readPack({ manifest: m, id, tier }: HumanRendererOptions) {
  if (!/^[a-z0-9][a-z0-9_-]{0,63}$/.test(id) || !['motion', 'face'].includes(tier)
    || !record(m) || m.version !== 1 || m.bird !== id || m.neutral !== 'neutral'
    || m.variant !== (tier === 'face' ? 'face' : undefined) || m.packBudgetMiB !== 8
    || !Number.isSafeInteger(m.totalBytes) || Number(m.totalBytes) <= 0 || Number(m.totalBytes) > 8 * 1024 * 1024
    || !record(m.size) || !dimension(m.size.width) || !dimension(m.size.height)
    || !record(m.frames) || !record(m.frames.neutral) || !record(m.face)
    || m.uniqueFrames !== Object.keys(m.frames).length || Object.keys(m.frames).length > 512)
    throw new Error('Invalid human catalog.')
  const face = parseCompanionFace(m.face, Object.keys(m.frames))
  if (face.heads.neutral?.angle !== 'front' || (id !== 'maya' && (face.angles.length !== 1 ||
    m.uniqueFrames !== 1 || m.frames.neutral.src !== 'behavior/rest.webp')))
    throw new Error('Invalid human anchor.')
  // The compositor receives no incoming clip or frame paths. The rest and
  // gesture loaders admit only their fixed names or validated sequences.
  const size = { width: m.size.width, height: m.size.height }
  const manifest: BirdMotionManifest = { size, neutral: 'neutral', frames: { neutral: true }, clips: {} }
  return { size, face, manifest }
}

/**
 * Create one presenter for one canvas. Load all gesture cels before the first
 * frame. Redraw the host background before each draw. No audio, wall-clock
 * loop, service credentials or network policy is owned by this renderer.
 */
export async function createHumanRenderer(options: HumanRendererOptions) {
  const { id, tier, loadImage, loadMayaImage } = options
  if (typeof loadImage !== 'function' || (id === 'maya' && typeof loadMayaImage !== 'function'))
    throw new Error('Missing human image loader.')
  const signal = options.signal ?? new AbortController().signal
  signal.throwIfAborted()
  const { size, face, manifest } = readPack(options)
  const createCanvas = options.createCanvas ?? (() => document.createElement('canvas'))
  const offscreen = createCanvas().getContext('2d', { willReadFrequently: true })
  if (!offscreen) throw new Error('Canvas unavailable.')
  const foreground = offscreen
  const maya = id === 'maya' && loadMayaImage
    ? await loadMayaCallArt(tier, size, face, signal, loadMayaImage) : null
  const stock = id === 'maya' ? null : await loadHumanStockCallArt(
    loadImage, size, parseStockBehavior(options.behavior, id, tier, size), face, signal)
  const loaded = maya ?? stock
  if (!loaded) {
    signal.throwIfAborted()
    throw new Error('Missing human rest art.')
  }
  const art = loaded
  const painter = createLayeredPainter({ manifest, base: '', layered: null }, face, {
    pilotShapes: true, steadyHead: true, pilotMouth: { FALLBACK_SLIGHT_REST, readSpeechMouth },
    loadImage: path => loadImage(path, signal), now: options.now, createCanvas,
  })
  let disposed = false
  const dispose = () => {
    if (disposed) return
    disposed = true
    signal.removeEventListener('abort', dispose)
    painter.dispose()
    art.dispose()
    foreground.canvas.width = foreground.canvas.height = 0
  }
  signal.addEventListener('abort', dispose, { once: true })
  try {
    signal.throwIfAborted()
    const [complete] = await Promise.all([art.ready, painter.preload()])
    signal.throwIfAborted()
    if (!complete || !painter.isReady()) throw new Error('Incomplete human artwork.')
  } catch (error) { dispose(); throw error }

  let first = true
  function draw(context: CanvasRenderingContext2D, input: HumanDrawInput = {}) {
    if (disposed) throw new Error('Human renderer disposed.')
    const { canvas } = context
    const { width, height } = canvas
    const panelCenterX = input.panelCenterX ?? width / 2
    const deskTopY = input.deskTopY ?? Math.round(height * 0.74)
    if (!(deskTopY > 0 && deskTopY <= height && panelCenterX > 0 && panelCenterX < width))
      throw new Error('Invalid human framing.')
    const desk = { deskTopY, panelCenterX }
    const stockPlan = tier === 'motion' && stock?.deskPlan(width, desk, Boolean(input.full))
    const plan = tier === 'face' ? faceCamera(size, width, height, panelCenterX / width - .5)
      : stockPlan || maya!.mayaDeskPlan(size, width, desk, Boolean(input.full))
    const clock = paintClock(input.signal ?? null)
    if (clock && !clock.mediaTimeSec) clock.mediaTimeSec = () => clock.getAudioTimeMs() / 1000
    const speaking = !!clock?.active
    const time = clock?.getAudioTimeMs() ?? 0
    const level = clock?.getAmplitudeAt(time) ?? 0
    const reduced = !!input.reducedMotion
    const pose = art.frame(first ? null : input.playback ?? null, speaking, speaking, reduced)
    const layer = foreground.canvas
    if (layer.width !== width) layer.width = width
    if (layer.height !== height) layer.height = height
    foreground.clearRect(0, 0, width, height)
    const { src, dst } = plan
    foreground.drawImage(pose.bitmap, src.sx, src.sy, src.sw, src.sh, dst.x, dst.y, dst.w, dst.h)
    if (pose.baked) {
      canvas.dataset.faceMouth = 'closed'
      canvas.dataset.faceEyes = ''
      canvas.dataset.faceExpression = 'neutral'
    } else {
      painter({
        canvas, context: foreground, bitmap: pose.bitmap, rect: src, drawPlan: plan, frame: 'neutral',
        level, scene: speaking ? 'speaking' : 'idle', timeSec: time / 1000, timingSignal: clock,
        reduced, skipBreathRedraw: true,
        ...(maya ? { maya: { art: maya, brow: pose.brow } } : {}),
        ...(stock ? { stockHuman: { warps: stock.warps, brow: pose.brow } } : {}),
      })
    }
    const bottom = tier === 'face' ? height : Math.min(height, Math.round(stockPlan
      ? stockPlan.deskClipY : deskTopY + dst.h * 15 / 426))
    context.drawImage(layer, 0, 0, width, bottom, 0, 0, width, bottom)
    first = false
    const timing = speaking && !reduced ? clock.speechMode ?? 'rest' : 'rest'
    const mouth = canvas.dataset.faceMouth ?? 'closed'
    Object.assign(canvas.dataset, { sceneId: id, sceneTier: tier, sceneReady: 'true',
      sceneTiming: timing, scenePose: pose.kind, sceneMouth: mouth })
    return { pose: pose.kind, mouth, timing, deskTopY: tier === 'motion' ? deskTopY : null }
  }
  return { draw, dispose }
}
